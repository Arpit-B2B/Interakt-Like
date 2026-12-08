import { NextResponse } from 'next/server';
import crypto from 'crypto';
import {
  requireAuth,
  hasPermission,
  userCanManageOwnedResource,
  isAdminUser,
  sanitizeTemplateForUser,
} from '@/lib/server/auth';
import { queryOne, execute, parseJson, toIsoString } from '@/lib/server/db';
import { submitMetaMessageTemplate } from '@/lib/server/whatsapp';
import type { WhatsAppTemplateButton, WhatsAppTemplateHeader } from '@/lib/types';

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
        { message: 'Forbidden: You do not have permission to submit templates.' },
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
        { message: 'Forbidden: You can only submit WhatsApp templates within your team.' },
        { status: 403 }
      );
    }

    const reqBody = await request.json().catch(() => ({}));
    const sampleValues = reqBody?.sample_values || null;

    const existingHeader = parseJson<WhatsAppTemplateHeader | null>(template.header, null);
    const parsedButtons = parseJson<WhatsAppTemplateButton[]>(template.buttons, []);
    const fallbackMetaId = 'waba_tpl_' + crypto.randomBytes(6).toString('hex');

    const submitResult = await submitMetaMessageTemplate({
      tenantId: user.tenant_id,
      name: template.name,
      category: template.category,
      language: template.language,
      header: existingHeader,
      body: template.body,
      footer: template.footer,
      buttons: parsedButtons,
      sampleValues,
      fallbackMetaId,
    });

    if (!submitResult.ok) {
      return NextResponse.json(
        {
          message: submitResult.errorMessage || 'Meta rejected the template format.',
          ...(submitResult.validationErrors ? { errors: submitResult.validationErrors } : {}),
          ...(submitResult.metaError ? { error: submitResult.metaError } : {}),
        },
        { status: submitResult.statusCode || 422 }
      );
    }

    const realMetaId = submitResult.metaTemplateId || fallbackMetaId;
    const metaNote = submitResult.note || 'Template submitted for review.';
    const updatedHeader = submitResult.resolvedHeader ?? existingHeader;

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    await execute(
      'UPDATE templates SET header = ?, meta_template_id = ?, status = ?, updated_at = ? WHERE id = ?',
      [
        updatedHeader ? JSON.stringify(updatedHeader) : null,
        realMetaId,
        'submitted',
        nowStr,
        template.id,
      ]
    );

    const updated = await queryOne<any>('SELECT * FROM templates WHERE id = ?', [template.id]);

    return NextResponse.json({
      message: 'Template submitted to Meta Graph API for review',
      data: sanitizeTemplateForUser(
        {
          ...updated,
          header: parseJson(updated.header, null),
          buttons: parseJson(updated.buttons, null),
          created_at: toIsoString(updated.created_at),
        },
        user
      ),
      meta: {
        status: 'submitted',
        meta_id: isAdminUser(user) ? realMetaId : null,
        note: metaNote,
      },
    });
  } catch (error: any) {
    console.error('Submit template error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
