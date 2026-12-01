import { NextResponse } from 'next/server';
import { requireAuth, hasPermission, isDepartmentScopedUser } from '@/lib/server/auth';
import { queryOne, execute, parseJson } from '@/lib/server/db';
import { encryptSecret, decryptSecret, maskSecret } from '@/lib/server/crypto';

export const dynamic = 'force-dynamic';

function buildSafeCrmConfig(crmSettings: Record<string, any>) {
  const plaintextKey = decryptSecret(crmSettings.api_key);
  const hasApiKey = Boolean(plaintextKey);

  return {
    enabled: Boolean(crmSettings.enabled),
    crm_name: crmSettings.crm_name || '',
    api_url: crmSettings.api_url || '',
    api_key: '',
    has_api_key: hasApiKey,
    masked_api_key: hasApiKey ? maskSecret(plaintextKey) : null,
    tenant_id: crmSettings.tenant_id || '',
    auto_sync: Boolean(crmSettings.auto_sync),
    last_sync_at: crmSettings.last_sync_at || null,
    last_sync_status: crmSettings.last_sync_status || null,
    synced_contacts_count: Number(crmSettings.synced_contacts_count) || 0,
  };
}

export async function GET(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (isDepartmentScopedUser(user) || !hasPermission(user, 'manage_settings')) {
      return NextResponse.json(
        { message: 'Unauthorized. CRM integration settings are restricted to Admin users.' },
        { status: 403 }
      );
    }

    const tenant = await queryOne<any>('SELECT settings FROM tenants WHERE id = ?', [user.tenant_id]);
    const settings = parseJson<Record<string, any>>(tenant?.settings, {});
    const safeConfig = buildSafeCrmConfig(settings.crm_integration || {});

    return NextResponse.json({
      ...safeConfig,
      config: safeConfig,
    });
  } catch (error: any) {
    console.error('CRM config get error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

async function handleSaveCrmSettings(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (isDepartmentScopedUser(user) || !hasPermission(user, 'manage_settings')) {
      return NextResponse.json(
        { message: 'Unauthorized. Admin permission required.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { enabled, crm_name, api_url, api_key, tenant_id: externalTenant, auto_sync } = body;

    const cleanUrl = typeof api_url === 'string' ? api_url.trim() : '';
    const cleanExternalTenant = typeof externalTenant === 'string' ? externalTenant.trim() : '';
    const incomingKey = typeof api_key === 'string' ? api_key.trim() : '';

    if (!cleanUrl) {
      return NextResponse.json(
        { message: 'External CRM API URL is required.', errors: { api_url: ['API URL is required.'] } },
        { status: 422 }
      );
    }

    try {
      const parsed = new URL(cleanUrl);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        throw new Error('Unsupported protocol');
      }
    } catch {
      return NextResponse.json(
        { message: 'Please enter a valid HTTP or HTTPS API URL.' },
        { status: 422 }
      );
    }

    const tenant = await queryOne<any>('SELECT * FROM tenants WHERE id = ?', [user.tenant_id]);
    const currentSettings = parseJson<Record<string, any>>(tenant?.settings, {});
    const existingCrm = currentSettings.crm_integration || {};

    const plaintextKey = incomingKey || decryptSecret(existingCrm.api_key);
    if (!plaintextKey) {
      return NextResponse.json(
        { message: 'CRM API Key is required.', errors: { api_key: ['API Key is required.'] } },
        { status: 422 }
      );
    }

    const crmSettings = {
      ...existingCrm,
      enabled: Boolean(enabled),
      crm_name: typeof crm_name === 'string' && crm_name.trim() ? crm_name.trim() : 'Custom CRM',
      api_url: cleanUrl,
      api_key: encryptSecret(plaintextKey),
      tenant_id: cleanExternalTenant,
      auto_sync: Boolean(auto_sync),
    };

    currentSettings.crm_integration = crmSettings;
    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    await execute('UPDATE tenants SET settings = ?, updated_at = ? WHERE id = ?', [
      JSON.stringify(currentSettings),
      nowStr,
      user.tenant_id,
    ]);

    const safeConfig = buildSafeCrmConfig(crmSettings);

    return NextResponse.json({
      message: 'CRM integration credentials saved successfully',
      data: safeConfig,
      config: safeConfig,
    });
  } catch (error: any) {
    console.error('CRM config update error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  return handleSaveCrmSettings(request);
}

export async function PUT(request: Request) {
  return handleSaveCrmSettings(request);
}
