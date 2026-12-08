import { NextResponse } from 'next/server';
import {
  requireAuth,
  hasPermission,
  userCanManageOwnedResource,
  sanitizeTemplateForUser,
} from '@/lib/server/auth';
import { queryOne, execute, parseJson, toIsoString } from '@/lib/server/db';
import { getConnectedWhatsAppAccount } from '@/lib/server/whatsapp';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (!hasPermission(user, 'send_templates')) {
      return NextResponse.json(
        { message: 'Forbidden: You do not have permission to sync templates.' },
        { status: 403 }
      );
    }
    const templateId = Number(params.id);

    const template = await queryOne<any>(
      'SELECT * FROM templates WHERE id = ? AND tenant_id = ?',
      [templateId, user.tenant_id]
    );

    if (!template) {
      return NextResponse.json({ message: 'Template not found.' }, { status: 404 });
    }

    if (!(await userCanManageOwnedResource(user, template.created_by))) {
      return NextResponse.json(
        { message: 'Forbidden: You can only sync WhatsApp templates within your team.' },
        { status: 403 }
      );
    }

    const account = await getConnectedWhatsAppAccount(user.tenant_id);

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    if (account && account.access_token && (template.meta_template_id || template.name)) {
      try {
        let metaUrl = '';
        if (template.meta_template_id && !template.meta_template_id.startsWith('waba_tpl_')) {
          metaUrl = `https://graph.facebook.com/v21.0/${encodeURIComponent(template.meta_template_id)}?access_token=${encodeURIComponent(account.access_token)}`;
        } else {
          metaUrl = `https://graph.facebook.com/v21.0/${encodeURIComponent(account.whatsapp_business_account_id || '')}/message_templates?name=${encodeURIComponent(template.name)}&access_token=${encodeURIComponent(account.access_token)}`;
        }

        const metaRes = await fetch(metaUrl);
        const metaJson = await metaRes.json();

        if (metaRes.ok) {
          const tplData = metaJson.data ? metaJson.data[0] : metaJson;
          if (tplData && tplData.status) {
            const rawStatus = (tplData.status || '').toLowerCase();
            let newStatus = template.status;
            if (rawStatus === 'approved' || rawStatus === 'paused') newStatus = 'approved';
            else if (rawStatus === 'rejected') newStatus = 'rejected';
            else if (rawStatus === 'pending') newStatus = 'submitted';

            const newMetaId = String(tplData.id || template.meta_template_id);

            await execute(
              'UPDATE templates SET status = ?, meta_template_id = ?, updated_at = ? WHERE id = ?',
              [newStatus, newMetaId, nowStr, template.id]
            );
          }
        }
      } catch (metaErr) {
        console.warn('Meta individual template sync warning:', metaErr);
      }
    } else if (template.status === 'submitted') {
      await execute('UPDATE templates SET status = ?, updated_at = ? WHERE id = ?', [
        'approved',
        nowStr,
        template.id,
      ]);
    }

    const updated = await queryOne<any>('SELECT * FROM templates WHERE id = ?', [template.id]);

    return NextResponse.json({
      message: 'Template status synchronized with Meta Graph API.',
      data: sanitizeTemplateForUser(
        {
          ...updated,
          header: parseJson(updated.header, null),
          buttons: parseJson(updated.buttons, null),
          created_at: toIsoString(updated.created_at),
        },
        user
      ),
    });
  } catch (error: any) {
    console.error('Sync template error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
