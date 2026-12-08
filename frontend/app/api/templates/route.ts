import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import {
  requireAuth,
  hasPermission,
  getManagedScope,
  buildCreatorVisibilityConditionForIds,
  isAdminUser,
  sanitizeTemplateForUser,
} from '@/lib/server/auth';
import { query, queryOne, execute, parseJson, toIsoString } from '@/lib/server/db';
import { buildMetaTemplateComponents, getConnectedWhatsAppAccount } from '@/lib/server/whatsapp';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const searchParams = request.nextUrl.searchParams;

    const category = searchParams.get('category');
    const status = searchParams.get('status');
    const search = searchParams.get('search');

    const whereClauses: string[] = ['t.tenant_id = ?'];
    const whereParams: any[] = [user.tenant_id];

    const scope = await getManagedScope(user);
    const creatorVis = buildCreatorVisibilityConditionForIds(scope.visibleUserIds, 't.created_by');
    if (creatorVis.sql !== '1=1') {
      whereClauses.push(creatorVis.sql);
      whereParams.push(...creatorVis.params);
    }

    if (category) {
      whereClauses.push('t.category = ?');
      whereParams.push(category);
    }

    if (status) {
      whereClauses.push('t.status = ?');
      whereParams.push(status);
    }

    if (search) {
      whereClauses.push('(t.name LIKE ? OR t.body LIKE ?)');
      whereParams.push(`%${search}%`, `%${search}%`);
    }

    const templates = await query<any>(
      `SELECT t.*, u.name as creator_name
       FROM templates t
       LEFT JOIN users u ON t.created_by = u.id
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY t.created_at DESC`,
      whereParams
    );

    const result = templates.map((t) =>
      sanitizeTemplateForUser(
        {
          id: t.id,
          tenant_id: t.tenant_id,
          created_by: t.created_by ?? null,
          creator: t.created_by ? { id: t.created_by, name: t.creator_name || 'User' } : null,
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

    return NextResponse.json(result);
  } catch (error: any) {
    console.error('Templates list error:', error);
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
    if (!hasPermission(user, 'send_templates')) {
      return NextResponse.json(
        { message: 'Forbidden: You do not have permission to create or submit templates.' },
        { status: 403 }
      );
    }
    const body = await request.json();
    const { name, category, language, header, body: templateBody, footer, buttons, submit_to_meta } = body;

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

    let status = 'draft';
    let metaTemplateId = null;

    if (submit_to_meta) {
      status = 'submitted';
      const account = await getConnectedWhatsAppAccount(user.tenant_id);

      if (account && account.access_token && account.whatsapp_business_account_id) {
        try {
          const built = await buildMetaTemplateComponents({
            accessToken: account.access_token,
            header,
            body: templateBody,
            footer,
            buttons,
            sampleValues: body.sample_values || null,
          });
          if (!built.success || !built.components) {
            return NextResponse.json(
              {
                message: built.error || 'Template validation failed for Meta submission.',
                ...(built.validationErrors ? { errors: built.validationErrors } : {}),
              },
              { status: 422 }
            );
          }
          if (header && typeof header === 'object' && built.resolvedHeader?.example) {
            header.example = built.resolvedHeader.example;
          }
          const components = built.components;

          const metaRes = await fetch(
            `https://graph.facebook.com/v21.0/${encodeURIComponent(account.whatsapp_business_account_id)}/message_templates`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${account.access_token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                name: cleanName,
                category: category.toUpperCase(),
                language: language || 'en_US',
                components,
              }),
            }
          );

          const metaData = await metaRes.json();
          if (metaRes.ok && metaData.id) {
            metaTemplateId = String(metaData.id);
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
    }

    const res = await execute(
      `INSERT INTO templates (tenant_id, created_by, name, category, language, header, body, footer, buttons, meta_template_id, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user.tenant_id,
        user.id,
        cleanName,
        category,
        language,
        header ? JSON.stringify(header) : null,
        templateBody,
        footer ? footer.trim() : null,
        buttons && buttons.length > 0 ? JSON.stringify(buttons) : null,
        metaTemplateId,
        status,
        nowStr,
        nowStr,
      ]
    );

    const template = await queryOne<any>('SELECT * FROM templates WHERE id = ?', [res.insertId]);

    return NextResponse.json(
      {
        message: submit_to_meta
          ? 'Template created and submitted to Meta for approval'
          : 'Template saved as draft',
        data: sanitizeTemplateForUser(
          {
            ...template,
            header: parseJson(template.header, null),
            buttons: parseJson(template.buttons, null),
            created_at: toIsoString(template.created_at),
            updated_at: toIsoString(template.updated_at),
          },
          user
        ),
        meta: submit_to_meta
          ? {
              status: 'submitted',
              meta_id: isAdminUser(user) ? metaTemplateId : null,
              note: 'Template dispatched to Meta Cloud API queue for review (usually reviewed within 1-24 hours).',
            }
          : null,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Create template error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
