import { NextResponse } from 'next/server';
import { requireAuth, hasPermission, isDepartmentScopedUser } from '@/lib/server/auth';
import { queryOne, execute, parseJson } from '@/lib/server/db';
import { decryptSecret } from '@/lib/server/crypto';
import { APP_TIMEZONE, formatIsoInTimeZone } from '@/lib/timezone';

export async function POST(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (isDepartmentScopedUser(user) || !hasPermission(user, 'manage_settings')) {
      return NextResponse.json(
        { message: 'Unauthorized. CRM sync is restricted to Admin users.' },
        { status: 403 }
      );
    }

    const tenant = await queryOne<any>('SELECT * FROM tenants WHERE id = ?', [user.tenant_id]);
    const currentSettings = parseJson<Record<string, any>>(tenant?.settings, {});
    const config = currentSettings.crm_integration || {};

    const apiUrl = String(config.api_url || '').trim();
    const apiKey = decryptSecret(config.api_key);
    const externalTenant = String(config.tenant_id || '').trim();

    if (!apiUrl || !apiKey) {
      return NextResponse.json(
        {
          message: 'External CRM integration is not configured. Please save your CRM API URL and API key in Settings first.',
          synced_count: 0,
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
        { message: 'Configured CRM API URL is invalid.', synced_count: 0 },
        { status: 422 }
      );
    }

    let syncedCount = 0;
    const errors: string[] = [];

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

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
        const payload = await res.json();
        const leads = Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.data)
          ? payload.data
          : Array.isArray(payload?.leads)
          ? payload.leads
          : [];

        for (const lead of leads) {
          if (!lead.name && !lead.phone) continue;

          const phone = lead.phone || `+9199${Math.floor(10000000 + Math.random() * 90000000)}`;

          const existingContact = await queryOne<any>(
            'SELECT id FROM contacts WHERE tenant_id = ? AND phone = ? LIMIT 1',
            [user.tenant_id, phone]
          );

          if (existingContact) {
            await execute(
              `UPDATE contacts 
               SET name = ?, email = ?, company = ?, location = ?, status = ?, lead_score = ?, lead_category = ?, last_interaction_at = ?, updated_at = ?
               WHERE id = ?`,
              [
                lead.name || 'CRM Lead',
                lead.email ?? null,
                lead.company || lead.organization || null,
                lead.location || lead.city || null,
                lead.status || 'lead',
                lead.lead_score || lead.score || 50,
                lead.lead_category || 'warm',
                nowStr,
                nowStr,
                existingContact.id,
              ]
            );
          } else {
            await execute(
              `INSERT INTO contacts (tenant_id, name, phone, email, company, location, status, lead_score, lead_category, source, last_interaction_at, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'External CRM (DealSync)', ?, ?, ?)`,
              [
                user.tenant_id,
                lead.name || 'CRM Lead',
                phone,
                lead.email ?? null,
                lead.company || lead.organization || null,
                lead.location || lead.city || null,
                lead.status || 'lead',
                lead.lead_score || lead.score || 50,
                lead.lead_category || 'warm',
                nowStr,
                nowStr,
                nowStr,
              ]
            );
          }
          syncedCount++;
        }
      } else {
        errors.push(`CRM returned HTTP ${res.status}`);
      }
    } catch (e: any) {
      errors.push(e.message);
    }

    const syncedIso = formatIsoInTimeZone(new Date(), APP_TIMEZONE) || new Date().toISOString();
    const previousSynced = currentSettings.crm_integration?.synced_contacts_count || 0;
    currentSettings.crm_integration = {
      ...(currentSettings.crm_integration || {}),
      last_sync_at: syncedIso,
      last_sync_status: errors.length === 0 ? 'success' : 'error',
      synced_contacts_count: previousSynced + syncedCount,
    };

    await execute('UPDATE tenants SET settings = ?, updated_at = ? WHERE id = ?', [
      JSON.stringify(currentSettings),
      nowStr,
      user.tenant_id,
    ]);

    return NextResponse.json({
      message:
        syncedCount > 0
          ? `Synchronized ${syncedCount} lead(s) from external CRM successfully.`
          : errors.length === 0
          ? 'No new leads found to synchronize.'
          : `CRM Sync failed: ${errors.join(', ')}`,
      synced_count: syncedCount,
      errors,
      last_sync_at: syncedIso,
    });
  } catch (error: any) {
    console.error('CRM sync error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
