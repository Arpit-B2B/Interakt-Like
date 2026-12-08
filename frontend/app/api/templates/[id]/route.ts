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

export const dynamic = 'force-dynamic';

export async function GET(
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

    if (!(await userCanManageOwnedResource(user, template.created_by))) {
      return NextResponse.json(
        { message: 'Forbidden: You can only view WhatsApp templates within your team.' },
        { status: 403 }
      );
    }

    const parsedHeader = parseJson(template.header, null);
    const parsedButtons = parseJson(template.buttons, null);

    return NextResponse.json({
      data: sanitizeTemplateForUser(
        {
          ...template,
          header: parsedHeader,
          buttons: parsedButtons,
          created_at: toIsoString(template.created_at),
          updated_at: toIsoString(template.updated_at),
        },
        user
      ),
    });
  } catch (error: any) {
    console.error('Get template error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

export async function PUT(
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
        { message: 'Forbidden: You do not have permission to edit or submit templates.' },
        { status: 403 }
      );
    }

    const templateId = Number(params.id);
    const existing = await queryOne<any>(
      'SELECT * FROM templates WHERE id = ? AND tenant_id = ?',
      [templateId, user.tenant_id]
    );

    if (!existing) {
      return NextResponse.json({ message: 'Template not found.' }, { status: 404 });
    }

    if (!(await userCanManageOwnedResource(user, existing.created_by))) {
      return NextResponse.json(
        { message: 'Forbidden: You can only edit WhatsApp templates within your team.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const {
      name,
      category,
      language,
      header,
      body: templateBody,
      footer,
      buttons,
      sample_values,
      submit_to_meta,
    } = body;

    const validationErrors: Record<string, string[]> = {};

    if (!name || typeof name !== 'string' || !name.trim()) {
      validationErrors.name = ['Template name is required.'];
    } else {
      const cleanName = name.toLowerCase().replace(/[^a-z0-9_]/g, '_');
      if (cleanName.length > 512) {
        validationErrors.name = ['Template name cannot exceed 512 characters.'];
      }
    }

    if (!category || !['utility', 'marketing', 'authentication'].includes(category)) {
      validationErrors.category = ['A valid category (utility, marketing, authentication) is required.'];
    }

    if (!language || typeof language !== 'string') {
      validationErrors.language = ['Language selection is required.'];
    }

    if (!templateBody || typeof templateBody !== 'string' || !templateBody.trim()) {
      validationErrors.body = ['Message body is required.'];
    } else if (templateBody.length > 1024) {
      validationErrors.body = ['Message body cannot exceed 1024 characters.'];
    }

    if (footer && footer.length > 60) {
      validationErrors.footer = ['Footer cannot exceed 60 characters.'];
    }

    if (footer && /{{[0-9]+}}/.test(footer)) {
      validationErrors.footer = ['Variables are not allowed in the template footer according to Meta guidelines.'];
    }

    if (header && header.type === 'TEXT') {
      if (header.text && header.text.length > 60) {
        validationErrors.header = ['Header text cannot exceed 60 characters.'];
      }
      const headerVarCount = (header.text?.match(/{{[0-9]+}}/g) || []).length;
      if (headerVarCount > 1) {
        validationErrors.header = ['Header text can contain at most one variable {{1}}.'];
      }
    }

    if (buttons && Array.isArray(buttons)) {
      if (buttons.length > 3) {
        validationErrors.buttons = ['Meta allows a maximum of 3 quick-reply or call-to-action buttons.'];
      }
      buttons.forEach((btn: any, idx: number) => {
        if (!btn.text || !btn.text.trim()) {
          validationErrors[`button_${idx}`] = [`Button #${idx + 1} requires label text.`];
        } else if (btn.text.length > 25) {
          validationErrors[`button_${idx}`] = [`Button #${idx + 1} text cannot exceed 25 characters.`];
        }
        if (btn.type === 'URL' && (!btn.url || !btn.url.trim())) {
          validationErrors[`button_${idx}_url`] = [`Button #${idx + 1} requires a valid URL destination.`];
        }
        if (btn.type === 'PHONE_NUMBER' && (!btn.phone_number || !btn.phone_number.trim())) {
          validationErrors[`button_${idx}_phone`] = [`Button #${idx + 1} requires a phone number with country code.`];
        }
      });
    }

    if (Object.keys(validationErrors).length > 0) {
      return NextResponse.json({ errors: validationErrors }, { status: 422 });
    }

    const cleanName = name.toLowerCase().replace(/[^a-z0-9_]/g, '_');
    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    let newStatus = existing.status;
    let metaTemplateId = existing.meta_template_id;
    let headerToSave = header;
    let metaNote =
      'Template dispatched to Meta Cloud API queue for review (usually reviewed within 1-24 hours).';

    if (submit_to_meta) {
      const fallbackMetaId = metaTemplateId || 'waba_tpl_' + crypto.randomBytes(6).toString('hex');
      const submitResult = await submitMetaMessageTemplate({
        tenantId: user.tenant_id,
        name: cleanName,
        category,
        language,
        header,
        body: templateBody,
        footer,
        buttons,
        sampleValues: sample_values || null,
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

      newStatus = 'submitted';
      metaTemplateId = submitResult.metaTemplateId || fallbackMetaId;
      if (submitResult.note) metaNote = submitResult.note;
      if (submitResult.resolvedHeader !== undefined) {
        headerToSave = submitResult.resolvedHeader;
      }
    } else if (existing.status === 'rejected') {
      newStatus = 'draft';
    }

    await execute(
      `UPDATE templates 
       SET name = ?, category = ?, language = ?, header = ?, body = ?, footer = ?, buttons = ?, meta_template_id = ?, status = ?, updated_at = ?
       WHERE id = ? AND tenant_id = ?`,
      [
        cleanName,
        category,
        language,
        headerToSave ? JSON.stringify(headerToSave) : null,
        templateBody,
        footer ? footer.trim() : null,
        buttons && buttons.length > 0 ? JSON.stringify(buttons) : null,
        metaTemplateId,
        newStatus,
        nowStr,
        templateId,
        user.tenant_id,
      ]
    );

    const updated = await queryOne<any>('SELECT * FROM templates WHERE id = ?', [templateId]);

    return NextResponse.json({
      message: submit_to_meta
        ? 'Template updated and submitted to Meta for approval'
        : 'Template updated successfully',
      data: sanitizeTemplateForUser(
        {
          ...updated,
          header: parseJson(updated.header, null),
          buttons: parseJson(updated.buttons, null),
          created_at: toIsoString(updated.created_at),
          updated_at: toIsoString(updated.updated_at),
        },
        user
      ),
      meta: submit_to_meta
        ? {
            status: 'submitted',
            meta_id: isAdminUser(user) ? metaTemplateId : null,
            note: metaNote,
          }
        : null,
    });
  } catch (error: any) {
    console.error('Update template error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

export async function DELETE(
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
        { message: 'Forbidden: You do not have permission to delete templates.' },
        { status: 403 }
      );
    }

    const templateId = Number(params.id);

    const template = await queryOne<any>(
      'SELECT id, created_by FROM templates WHERE id = ? AND tenant_id = ?',
      [templateId, user.tenant_id]
    );

    if (!template) {
      return NextResponse.json({ message: 'Template not found.' }, { status: 404 });
    }

    if (!(await userCanManageOwnedResource(user, template.created_by))) {
      return NextResponse.json(
        { message: 'Forbidden: You can only delete WhatsApp templates within your team.' },
        { status: 403 }
      );
    }

    await execute('DELETE FROM templates WHERE id = ?', [template.id]);

    return NextResponse.json({ message: 'Template deleted successfully' });
  } catch (error: any) {
    console.error('Delete template error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
