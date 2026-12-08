import { NextResponse } from 'next/server';
import { requireAuth, hasPermission, isDepartmentScopedUser, sanitizeTemplateForUser } from '@/lib/server/auth';
import { query, queryOne, execute, toIsoString, parseJson } from '@/lib/server/db';
import { getConnectedWhatsAppAccount } from '@/lib/server/whatsapp';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (isDepartmentScopedUser(user) || !hasPermission(user, 'manage_settings')) {
      return NextResponse.json(
        { message: 'Forbidden: Only Admin users can sync all workspace templates from Meta WABA.' },
        { status: 403 }
      );
    }

    const account = await getConnectedWhatsAppAccount(user.tenant_id);

    if (!account || !account.whatsapp_business_account_id || !account.access_token) {
      return NextResponse.json(
        { message: 'WhatsApp Cloud API account not connected. Please connect in Settings first.' },
        { status: 400 }
      );
    }

    const wabaId = account.whatsapp_business_account_id;
    const token = account.access_token;

    // Fetch approved & pending message templates from Meta Graph API
    const metaUrl = `https://graph.facebook.com/v21.0/${encodeURIComponent(
      wabaId
    )}/message_templates?access_token=${encodeURIComponent(token)}&limit=100`;

    const metaRes = await fetch(metaUrl);
    const metaJson = await metaRes.json();

    if (!metaRes.ok || metaJson.error) {
      console.error('Meta templates sync error:', metaJson.error);
      return NextResponse.json(
        {
          message: metaJson.error?.message || 'Failed to fetch templates from Meta WhatsApp Cloud API.',
          error: metaJson.error,
        },
        { status: 400 }
      );
    }

    const metaTemplates: any[] = metaJson.data || [];

    // Note: Do NOT delete any local templates or drafts during sync.
    // All local templates, drafts, and unapproved templates are safely preserved.

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    for (const tpl of metaTemplates) {
      const metaId = String(tpl.id);
      const name = tpl.name;
      const rawCategory = (tpl.category || 'UTILITY').toLowerCase();
      const category = ['marketing', 'utility', 'authentication'].includes(rawCategory)
        ? rawCategory
        : 'utility';
      const language = tpl.language || 'en_US';

      // Meta status: APPROVED, REJECTED, PENDING, PAUSED
      const rawStatus = (tpl.status || 'APPROVED').toLowerCase();
      let status: 'draft' | 'submitted' | 'approved' | 'rejected' = 'approved';
      if (rawStatus === 'approved' || rawStatus === 'paused') {
        status = 'approved';
      } else if (rawStatus === 'rejected') {
        status = 'rejected';
      } else if (rawStatus === 'pending') {
        status = 'submitted';
      }

      // Parse components: HEADER, BODY, FOOTER, BUTTONS
      const components: any[] = tpl.components || [];

      let headerData: any = null;
      let bodyText = '';
      let footerText = '';
      let buttonsData: any[] = [];

      for (const comp of components) {
        if (comp.type === 'HEADER') {
          headerData = {
            type: comp.format || 'TEXT',
            text: comp.text || null,
            example: comp.example || null,
          };
        } else if (comp.type === 'BODY') {
          bodyText = comp.text || '';
        } else if (comp.type === 'FOOTER') {
          footerText = comp.text || '';
        } else if (comp.type === 'BUTTONS') {
          buttonsData = comp.buttons || [];
        }
      }

      // Check if template already exists in our database
      const existing = await queryOne<any>(
        'SELECT id FROM templates WHERE tenant_id = ? AND (meta_template_id = ? OR (name = ? AND language = ?)) LIMIT 1',
        [user.tenant_id, metaId, name, language]
      );

      if (existing) {
        await execute(
          `UPDATE templates 
           SET name = ?, category = ?, language = ?, header = ?, body = ?, footer = ?, buttons = ?, meta_template_id = ?, status = ?, updated_at = ?
           WHERE id = ?`,
          [
            name,
            category,
            language,
            headerData ? JSON.stringify(headerData) : null,
            bodyText,
            footerText || null,
            buttonsData.length > 0 ? JSON.stringify(buttonsData) : null,
            metaId,
            status,
            nowStr,
            existing.id,
          ]
        );
      } else {
        await execute(
          `INSERT INTO templates (tenant_id, created_by, name, category, language, header, body, footer, buttons, meta_template_id, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            user.tenant_id,
            user.id,
            name,
            category,
            language,
            headerData ? JSON.stringify(headerData) : null,
            bodyText,
            footerText || null,
            buttonsData.length > 0 ? JSON.stringify(buttonsData) : null,
            metaId,
            status,
            nowStr,
            nowStr,
          ]
        );
      }
    }

    // Query synced templates
    const allTemplates = await query<any>(
      'SELECT * FROM templates WHERE tenant_id = ? ORDER BY created_at DESC',
      [user.tenant_id]
    );

    const formatted = allTemplates.map((t) =>
      sanitizeTemplateForUser(
        {
          id: t.id,
          tenant_id: t.tenant_id,
          name: t.name,
          category: t.category,
          language: t.language,
          header: parseJson(t.header, null),
          body: t.body,
          footer: t.footer,
          buttons: parseJson(t.buttons, null),
          meta_template_id: t.meta_template_id,
          status: t.status,
          created_at: toIsoString(t.created_at),
          updated_at: toIsoString(t.updated_at),
        },
        user
      )
    );

    return NextResponse.json({
      success: true,
      message: `Successfully synchronized ${metaTemplates.length} template(s) directly from Meta WhatsApp Cloud API.`,
      count: metaTemplates.length,
      data: formatted,
    });
  } catch (error: any) {
    console.error('Sync templates exception:', error);
    return NextResponse.json(
      { message: error.message || 'Internal server error while syncing templates from Meta.' },
      { status: 500 }
    );
  }
}
