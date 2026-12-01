import { NextResponse } from 'next/server';
import { requireAuth, hasPermission, isDepartmentScopedUser } from '@/lib/server/auth';
import { queryOne, parseJson } from '@/lib/server/db';
import { decryptSecret } from '@/lib/server/crypto';

export async function POST(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (isDepartmentScopedUser(user) || !hasPermission(user, 'manage_settings')) {
      return NextResponse.json(
        { message: 'Unauthorized. CRM integration testing is restricted to Admin users.' },
        { status: 403 }
      );
    }
    const body = await request.json().catch(() => ({}));

    const tenant = await queryOne<any>('SELECT settings FROM tenants WHERE id = ?', [user.tenant_id]);
    const settings = parseJson<Record<string, any>>(tenant?.settings, {});
    const config = settings.crm_integration || {};

    const apiUrl = String(body.api_url || config.api_url || '').trim();
    const apiKey = String(body.api_key || '').trim() || decryptSecret(config.api_key);
    const externalTenant = String(body.tenant_id ?? config.tenant_id ?? '').trim();

    if (!apiUrl || !apiKey) {
      return NextResponse.json(
        {
          success: false,
          message: 'Both CRM API URL endpoint and Authorization API Key are required.',
        },
        { status: 422 }
      );
    }

    try {
      const parsed = new URL(apiUrl);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        throw new Error('Invalid protocol');
      }
    } catch {
      return NextResponse.json(
        {
          success: false,
          message: 'Please provide a valid HTTP or HTTPS CRM API URL.',
        },
        { status: 422 }
      );
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000);

      const headers: Record<string, string> = {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      };
      if (externalTenant) {
        headers['x-tenant-id'] = externalTenant;
      }

      const res = await fetch(apiUrl, {
        method: 'GET',
        headers,
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json().catch(() => null);
        const count = Array.isArray(data)
          ? data.length
          : Array.isArray(data?.data)
          ? data.data.length
          : 1;

        return NextResponse.json({
          success: true,
          status_code: res.status,
          message: `Connection successful! External CRM returned ${count} lead record(s).`,
          preview: Array.isArray(data) ? data.slice(0, 2) : data,
        });
      }

      const bodyText = await res.text().catch(() => '');
      return NextResponse.json({
        success: false,
        status_code: res.status,
        message: `External CRM responded with HTTP ${res.status}: ${bodyText.slice(0, 300)}`,
      });
    } catch (e: any) {
      return NextResponse.json({
        success: false,
        status_code: 0,
        message: `Connection to external endpoint (${apiUrl}) could not be established: ${e.message}. Ensure the target CRM server is running and accessible.`,
        diagnostic: {
          target_url: apiUrl,
          x_tenant_id: externalTenant,
          auth_header_format: `Bearer ${apiKey.slice(0, 10)}...`,
        },
      });
    }
  } catch (error: any) {
    console.error('Test CRM connection error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
