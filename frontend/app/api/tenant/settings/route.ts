import { NextResponse } from 'next/server';
import { requireAuth, isAdminUser } from '@/lib/server/auth';
import { queryOne, execute, parseJson, toIsoString } from '@/lib/server/db';
import { APP_TIMEZONE, toUtcSqlDatetime } from '@/lib/timezone';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

interface TenantRow {
  id: number;
  name: string;
  slug: string;
  industry: string | null;
  status: string;
  trial_ends_at: string | Date | null;
  settings: unknown;
}

export async function GET(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const isAdmin = isAdminUser(user);

    const tenant = await queryOne<TenantRow>('SELECT * FROM tenants WHERE id = ?', [user.tenant_id]);
    if (!tenant) {
      return NextResponse.json({ message: 'Tenant not found.' }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const defaultSettings = {
      logo_url: null,
      currency: 'INR',
      timezone: APP_TIMEZONE,
      support_email: isAdmin ? user.email : null,
      support_phone: null,
      business_hours: {
        start: '09:00',
        end: '19:00',
        days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      },
      auto_assign: 'manual',
      allow_phone_search: true,
    };

    const currentSettings = parseJson<Record<string, unknown>>(tenant.settings, {});
    const mergedSettings = { ...defaultSettings, ...currentSettings, timezone: APP_TIMEZONE };

    if (!isAdmin) {
      return NextResponse.json(
        {
          restricted: true,
          tenant: {
            id: tenant.id,
            name: tenant.name,
            slug: tenant.slug,
            industry: tenant.industry,
            status: tenant.status,
            settings: {
              logo_url: mergedSettings.logo_url ?? null,
              currency: mergedSettings.currency ?? 'INR',
              timezone: APP_TIMEZONE,
              support_email: mergedSettings.support_email ?? null,
              support_phone: mergedSettings.support_phone ?? null,
              business_hours: mergedSettings.business_hours,
            },
          },
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        tenant: {
          id: tenant.id,
          name: tenant.name,
          slug: tenant.slug,
          industry: tenant.industry,
          status: tenant.status,
          trial_ends_at: toIsoString(tenant.trial_ends_at),
          settings: mergedSettings,
        },
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('Get settings error:', error);
    const message = error instanceof Error ? error.message : 'Server error';
    return NextResponse.json(
      { message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (!isAdminUser(user)) {
      return NextResponse.json(
        { message: 'Unauthorized. Only System Admin can update workspace settings.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const body = await request.json();
    const { name, industry, logo_url, currency, support_email, support_phone, business_hours, auto_assign, allow_phone_search } = body;

    if (!name || !currency) {
      return NextResponse.json(
        { errors: { name: ['Name and currency are required.'] } },
        { status: 422, headers: NO_STORE_HEADERS }
      );
    }

    const fixedTimezone = APP_TIMEZONE;

    const tenant = await queryOne<TenantRow>('SELECT * FROM tenants WHERE id = ?', [user.tenant_id]);
    if (!tenant) {
      return NextResponse.json({ message: 'Tenant not found.' }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const currentSettings = parseJson<Record<string, unknown>>(tenant.settings, {});
    const hasLogoUrlField =
      Object.prototype.hasOwnProperty.call(body, 'logo_url') && logo_url !== undefined;

    let resolvedLogoUrl: string | null =
      typeof currentSettings.logo_url === 'string' ? currentSettings.logo_url : null;
    if (hasLogoUrlField) {
      const normalizedLogoUrl = typeof logo_url === 'string' ? logo_url.trim() : '';
      if (
        normalizedLogoUrl &&
        !/^(https?:\/\/|\/(?:api\/)?(storage|icons)\/)/i.test(normalizedLogoUrl)
      ) {
        return NextResponse.json(
          { message: 'Logo URL must start with https://, http://, or be an uploaded /storage/ path.' },
          { status: 422, headers: NO_STORE_HEADERS }
        );
      }
      resolvedLogoUrl = normalizedLogoUrl || null;
    }

    const newSettings = {
      ...currentSettings,
      logo_url: resolvedLogoUrl,
      currency,
      timezone: fixedTimezone,
      support_email: support_email ?? null,
      support_phone: support_phone ?? null,
      business_hours: business_hours ?? currentSettings.business_hours,
      auto_assign: auto_assign ?? currentSettings.auto_assign ?? 'manual',
      allow_phone_search:
        allow_phone_search !== undefined ? Boolean(allow_phone_search) : (currentSettings.allow_phone_search ?? true),
    };

    const nowStr = toUtcSqlDatetime();

    await execute(
      'UPDATE tenants SET name = ?, industry = ?, settings = ?, updated_at = ? WHERE id = ?',
      [name, industry || tenant.industry, JSON.stringify(newSettings), nowStr, tenant.id]
    );

    return NextResponse.json(
      {
        message: 'Workspace settings updated successfully',
        tenant: {
          id: tenant.id,
          name,
          slug: tenant.slug,
          industry: industry || tenant.industry,
          status: tenant.status,
          trial_ends_at: toIsoString(tenant.trial_ends_at),
          settings: newSettings,
        },
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('Update settings error:', error);
    const message = error instanceof Error ? error.message : 'Server error';
    return NextResponse.json(
      { message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
