import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { queryOne, parseJson } from '@/lib/server/db';

export async function POST(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const body = await request.json().catch(() => ({}));

    const tenant = await queryOne<any>('SELECT settings FROM tenants WHERE id = ?', [user.tenant_id]);
    const settings = parseJson<Record<string, any>>(tenant?.settings, {});
    const config = settings.crm_integration || {};

    const apiUrl = body.api_url || config.api_url || 'http://192.168.10.113:3000/api/leads';
    const apiKey = body.api_key || config.api_key || '';
    const externalTenant = body.tenant_id || config.tenant_id || 'tenant-acme-corp';

    if (!apiUrl || !apiKey) {
      return NextResponse.json(
        {
          success: false,
          message: 'Both API URL endpoint and Authorization API Key are required.',
        },
        { status: 422 }
      );
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000);

      const res = await fetch(apiUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'x-tenant-id': externalTenant,
          'Content-Type': 'application/json',
        },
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
