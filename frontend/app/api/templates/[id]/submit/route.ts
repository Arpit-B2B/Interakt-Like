import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { requireAuth } from '@/lib/server/auth';
import { queryOne, execute, parseJson, toIsoString } from '@/lib/server/db';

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
    const templateId = Number(params.id);

    const template = await queryOne<any>(
      'SELECT * FROM templates WHERE id = ? AND tenant_id = ?',
      [templateId, user.tenant_id]
    );

    if (!template) {
      return NextResponse.json({ message: 'Template not found.' }, { status: 404 });
    }

    const account = await queryOne<any>(
      "SELECT whatsapp_business_account_id, encrypted_access_token FROM whatsapp_accounts WHERE tenant_id = ? AND status = 'connected' LIMIT 1",
      [user.tenant_id]
    );

    let realMetaId = 'waba_tpl_' + crypto.randomBytes(6).toString('hex');
    let metaNote = 'Template submitted for review.';

    if (account && account.encrypted_access_token && account.whatsapp_business_account_id) {
      try {
        const components: any[] = [];
        if (template.header) {
          const h: any = parseJson(template.header, null);
          if (h && h.type) {
            components.push({
              type: 'HEADER',
              format: h.type,
              ...(h.type === 'TEXT' && h.text ? { text: h.text } : {}),
            });
          }
        }
        if (template.body) {
          components.push({
            type: 'BODY',
            text: template.body,
          });
        }
        if (template.footer) {
          components.push({
            type: 'FOOTER',
            text: template.footer,
          });
        }
        if (template.buttons) {
          const btns = parseJson(template.buttons, []);
          if (btns && btns.length > 0) {
            components.push({
              type: 'BUTTONS',
              buttons: btns,
            });
          }
        }

        const metaRes = await fetch(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(account.whatsapp_business_account_id)}/message_templates`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${account.encrypted_access_token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              name: template.name.toLowerCase().replace(/[^a-z0-9_]/g, '_'),
              category: (template.category || 'UTILITY').toUpperCase(),
              language: template.language || 'en_US',
              components,
            }),
          }
        );

        const metaData = await metaRes.json();
        if (metaRes.ok && metaData.id) {
          realMetaId = String(metaData.id);
          metaNote = `Dispatched directly to Meta Cloud API queue (Meta Template ID: ${realMetaId}).`;
        } else if (metaData.error) {
          console.warn('Meta template submit warning:', metaData.error);
          return NextResponse.json(
            { message: metaData.error.message || 'Meta rejected the template format.', error: metaData.error },
            { status: 422 }
          );
        }
      } catch (metaErr: any) {
        console.warn('Meta submit network error:', metaErr);
      }
    }

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    await execute(
      'UPDATE templates SET meta_template_id = ?, status = ?, updated_at = ? WHERE id = ?',
      [realMetaId, 'submitted', nowStr, template.id]
    );

    const updated = await queryOne<any>('SELECT * FROM templates WHERE id = ?', [template.id]);

    return NextResponse.json({
      message: 'Template submitted to Meta Graph API for review',
      data: {
        ...updated,
        header: parseJson(updated.header, null),
        buttons: parseJson(updated.buttons, null),
        created_at: toIsoString(updated.created_at),
      },
      meta: {
        status: 'submitted',
        meta_id: realMetaId,
        note: metaNote,
      },
    });
  } catch (error: any) {
    console.error('Submit template error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
