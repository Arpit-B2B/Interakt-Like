import { NextResponse } from 'next/server';
import { requireAuth, hasPermission } from '@/lib/server/auth';
import { queryOne, execute, parseJson } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;

    const tenant = await queryOne<any>('SELECT settings FROM tenants WHERE id = ?', [user.tenant_id]);
    const settings = parseJson<Record<string, any>>(tenant?.settings, {});
    const crmSettings = settings.crm_integration || {};

    const defaultConfig = {
      enabled: false,
      crm_name: 'DealSync / Custom CRM',
      api_url: 'http://192.168.10.113:3000/api/leads',
      api_key: 'ds_live_c430febf4e7b16705f5ee27055f7530cb8f10830e7f36030',
      tenant_id: 'tenant-acme-corp',
      auto_sync: false,
      last_sync_at: null,
      last_sync_status: null,
      synced_contacts_count: 0,
    };

    return NextResponse.json({ ...defaultConfig, ...crmSettings });
  } catch (error: any) {
    console.error('CRM config get error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (user.role !== 'tenant_admin' && !hasPermission(user, 'manage_settings')) {
      return NextResponse.json(
        { message: 'Unauthorized. Admin permission required.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { enabled, crm_name, api_url, api_key, tenant_id: externalTenant, auto_sync } = body;

    if (!api_url || !api_key || !externalTenant) {
      return NextResponse.json(
        { errors: { api_url: ['API URL, API Key, and Tenant ID are required.'] } },
        { status: 422 }
      );
    }

    const tenant = await queryOne<any>('SELECT * FROM tenants WHERE id = ?', [user.tenant_id]);
    const currentSettings = parseJson<Record<string, any>>(tenant?.settings, {});

    const crmSettings = {
      ...(currentSettings.crm_integration || {}),
      enabled: Boolean(enabled),
      crm_name: crm_name || 'DealSync / Custom CRM',
      api_url,
      api_key,
      tenant_id: externalTenant,
      auto_sync: Boolean(auto_sync),
    };

    currentSettings.crm_integration = crmSettings;
    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    await execute('UPDATE tenants SET settings = ?, updated_at = ? WHERE id = ?', [
      JSON.stringify(currentSettings),
      nowStr,
      user.tenant_id,
    ]);

    return NextResponse.json({
      message: 'CRM integration credentials saved successfully',
      data: crmSettings,
    });
  } catch (error: any) {
    console.error('CRM config update error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
