import { NextResponse } from 'next/server';
import { requireAuth, hasPermission, isDepartmentScopedUser } from '@/lib/server/auth';
import { queryOne, execute, parseJson, toIsoString } from '@/lib/server/db';
import { APP_TIMEZONE } from '@/lib/timezone';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (isDepartmentScopedUser(user) || !hasPermission(user, 'manage_settings')) {
      return NextResponse.json(
        { message: 'Unauthorized. Workspace settings are restricted to Admin users.' },
        { status: 403 }
      );
    }

    const tenant = await queryOne<any>('SELECT * FROM tenants WHERE id = ?', [user.tenant_id]);
    if (!tenant) {
      return NextResponse.json({ message: 'Tenant not found.' }, { status: 404 });
    }

    const defaultSettings = {
      logo_url: null,
      currency: 'INR',
      timezone: APP_TIMEZONE,
      support_email: user.email,
      support_phone: null,
      business_hours: {
        start: '09:00',
        end: '19:00',
        days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      },
      auto_assign: 'manual',
      allow_phone_search: true,
    };

    const currentSettings = parseJson<Record<string, any>>(tenant.settings, {});
    const mergedSettings = { ...defaultSettings, ...currentSettings, timezone: APP_TIMEZONE };

    return NextResponse.json({
      tenant: {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        industry: tenant.industry,
        status: tenant.status,
        trial_ends_at: toIsoString(tenant.trial_ends_at),
        settings: mergedSettings,
      },
    });
  } catch (error: any) {
    console.error('Get settings error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (isDepartmentScopedUser(user) || !hasPermission(user, 'manage_settings')) {
      return NextResponse.json(
        { message: 'Unauthorized. Manage settings permission required.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { name, industry, logo_url, currency, timezone, support_email, support_phone, business_hours, auto_assign, allow_phone_search } = body;

    if (!name || !currency) {
      return NextResponse.json(
        { errors: { name: ['Name and currency are required.'] } },
        { status: 422 }
      );
    }

    const fixedTimezone = APP_TIMEZONE;

    const tenant = await queryOne<any>('SELECT * FROM tenants WHERE id = ?', [user.tenant_id]);
    if (!tenant) {
      return NextResponse.json({ message: 'Tenant not found.' }, { status: 404 });
    }

    const normalizedLogoUrl = typeof logo_url === 'string' ? logo_url.trim() : '';
    if (
      normalizedLogoUrl &&
      !/^(https?:\/\/|\/(storage|icons)\/)/i.test(normalizedLogoUrl)
    ) {
      return NextResponse.json(
        { message: 'Logo URL must start with https://, http://, or be an uploaded /storage/ path.' },
        { status: 422 }
      );
    }

    const currentSettings = parseJson<Record<string, any>>(tenant.settings, {});
    const newSettings = {
      ...currentSettings,
      logo_url: normalizedLogoUrl || null,
      currency,
      timezone: fixedTimezone,
      support_email: support_email ?? null,
      support_phone: support_phone ?? null,
      business_hours: business_hours ?? currentSettings.business_hours,
      auto_assign: auto_assign ?? currentSettings.auto_assign ?? 'manual',
      allow_phone_search:
        allow_phone_search !== undefined ? Boolean(allow_phone_search) : (currentSettings.allow_phone_search ?? true),
    };

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    await execute(
      'UPDATE tenants SET name = ?, industry = ?, settings = ?, updated_at = ? WHERE id = ?',
      [name, industry || tenant.industry, JSON.stringify(newSettings), nowStr, tenant.id]
    );

    return NextResponse.json({
      message: 'Workspace settings updated successfully',
      tenant: {
        id: tenant.id,
        name,
        slug: tenant.slug,
        industry: industry || tenant.industry,
        settings: newSettings,
      },
    });
  } catch (error: any) {
    console.error('Update settings error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
