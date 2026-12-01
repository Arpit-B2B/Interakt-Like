import { NextResponse } from 'next/server';
import {
  requireAuth,
  hasPermission,
  isDepartmentScopedUser,
  userCanAccessContact,
} from '@/lib/server/auth';
import { query, queryOne, execute, toIsoString } from '@/lib/server/db';
import { normalizePhone, findExistingContactByPhone } from '@/lib/server/contacts';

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
    const contactId = Number(params.id);

    const contact = await queryOne<any>(
      `SELECT c.*, u.id as u_id, u.name as u_name
       FROM contacts c
       LEFT JOIN users u ON c.owner_id = u.id
       WHERE c.id = ? AND c.tenant_id = ?`,
      [contactId, user.tenant_id]
    );

    if (!contact) {
      return NextResponse.json({ message: 'Contact not found.' }, { status: 404 });
    }

    if (!(await userCanAccessContact(user, contact.id))) {
      return NextResponse.json(
        { message: 'Forbidden: You can only view contacts you created or were allotted.' },
        { status: 403 }
      );
    }

    const tags = await query<any>(
      `SELECT t.id, t.name, t.color
       FROM contact_tags ct
       JOIN tags t ON ct.tag_id = t.id
       WHERE ct.contact_id = ?`,
      [contact.id]
    );

    const deals = await query<any>(
      `SELECT d.*, s.name as stage_name, s.color as stage_color
       FROM deals d
       JOIN pipeline_stages s ON d.stage_id = s.id
       WHERE d.contact_id = ? AND d.tenant_id = ?`,
      [contact.id, user.tenant_id]
    );

    const tasks = await query<any>(
      'SELECT * FROM tasks WHERE contact_id = ? AND tenant_id = ? ORDER BY due_date ASC',
      [contact.id, user.tenant_id]
    );

    const conversations = await query<any>(
      `SELECT cv.*, u.id as u_id, u.name as u_name
       FROM conversations cv
       LEFT JOIN users u ON cv.assigned_user_id = u.id
       WHERE cv.contact_id = ? AND cv.tenant_id = ?`,
      [contact.id, user.tenant_id]
    );

    return NextResponse.json({
      ...contact,
      opt_in_status: contact.opt_in_status || 'opted_in',
      opt_in_updated_at: toIsoString(contact.opt_in_updated_at),
      last_interaction_at: toIsoString(contact.last_interaction_at),
      tags,
      owner: contact.u_id ? { id: contact.u_id, name: contact.u_name } : null,
      deals: deals.map((d) => ({
        ...d,
        stage: { id: d.stage_id, name: d.stage_name, color: d.stage_color },
      })),
      tasks: tasks.map((t) => ({ ...t, due_date: toIsoString(t.due_date) })),
      conversations: conversations.map((cv) => ({
        ...cv,
        last_message_at: toIsoString(cv.last_message_at),
        assigned_user: cv.u_id ? { id: cv.u_id, name: cv.u_name } : null,
      })),
    });
  } catch (error: any) {
    console.error('Contact show error:', error);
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
    if (!hasPermission(user, 'manage_contacts')) {
      return NextResponse.json(
        { message: 'Unauthorized: Permission "manage_contacts" required.' },
        { status: 403 }
      );
    }

    const contactId = Number(params.id);
    const body = await request.json();

    const contact = await queryOne<any>(
      'SELECT * FROM contacts WHERE id = ? AND tenant_id = ?',
      [contactId, user.tenant_id]
    );

    if (!contact) {
      return NextResponse.json({ message: 'Contact not found.' }, { status: 404 });
    }

    if (!(await userCanAccessContact(user, contact.id))) {
      return NextResponse.json(
        { message: 'Forbidden: You can only update contacts you created or were allotted.' },
        { status: 403 }
      );
    }

    const { name, phone, email, company, location, status, lead_score, lead_category, owner_id, tag_ids } = body;
    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const scopedUser = isDepartmentScopedUser(user);

    let nextOwnerId = contact.owner_id;
    if (!scopedUser && owner_id !== undefined) {
      if (owner_id === null || owner_id === '') {
        nextOwnerId = null;
      } else {
        const targetOwner = await queryOne<{ id: number }>(
          'SELECT id FROM users WHERE id = ? AND tenant_id = ? LIMIT 1',
          [Number(owner_id), user.tenant_id]
        );
        if (!targetOwner) {
          return NextResponse.json(
            { message: 'Selected allotted user was not found in this workspace.' },
            { status: 422 }
          );
        }
        nextOwnerId = targetOwner.id;
      }
    }

    let normalizedPhone: string | null = null;
    if (phone !== undefined && phone !== null && phone !== '') {
      const phoneNorm = normalizePhone(phone);
      if (!phoneNorm.valid) {
        return NextResponse.json(
          { errors: { phone: [phoneNorm.error || 'Invalid phone number format.'] } },
          { status: 422 }
        );
      }
      normalizedPhone = phoneNorm.formatted;

      // Strict tenant-wide duplicate prevention across contacts
      const existing = await findExistingContactByPhone(user.tenant_id, normalizedPhone, contact.id);
      if (existing) {
        return NextResponse.json(
          {
            message: `Cannot update phone: another contact with phone number "${existing.phone}" already exists in your workspace (${existing.name}). Duplicate contacts are not permitted.`,
            error_code: 'DUPLICATE_CONTACT',
            duplicate_contact: {
              id: existing.id,
              name: existing.name,
              phone: existing.phone,
            },
          },
          { status: 409 }
        );
      }
    }

    try {
      await execute(
        `UPDATE contacts
         SET name = COALESCE(?, name),
             phone = COALESCE(?, phone),
             email = ?,
             company = ?,
             location = ?,
             status = COALESCE(?, status),
             lead_score = COALESCE(?, lead_score),
             lead_category = COALESCE(?, lead_category),
             owner_id = ?,
             updated_at = ?
         WHERE id = ?`,
        [
          name ?? null,
          normalizedPhone ?? null,
          email !== undefined ? email : contact.email,
          company !== undefined ? company : contact.company,
          location !== undefined ? location : contact.location,
          status ?? null,
          lead_score ?? null,
          lead_category ?? null,
          nextOwnerId,
          nowStr,
          contact.id,
        ]
      );
    } catch (updateErr: any) {
      if (updateErr.code === 'ER_DUP_ENTRY' || updateErr.message?.includes('unique_tenant_phone')) {
        return NextResponse.json(
          {
            message: `Cannot update phone: another contact with this phone already exists in your workspace. Duplicate contacts are not permitted.`,
            error_code: 'DUPLICATE_CONTACT',
          },
          { status: 409 }
        );
      }
      throw updateErr;
    }

    if (tag_ids !== undefined && Array.isArray(tag_ids)) {
      await execute('DELETE FROM contact_tags WHERE contact_id = ?', [contact.id]);
      for (const tid of tag_ids) {
        await execute(
          'INSERT INTO contact_tags (tenant_id, contact_id, tag_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
          [user.tenant_id, contact.id, tid, nowStr, nowStr]
        );
      }
    }

    const tags = await query<any>(
      `SELECT t.id, t.name, t.color
       FROM contact_tags ct
       JOIN tags t ON ct.tag_id = t.id
       WHERE ct.contact_id = ?`,
      [contact.id]
    );

    const updated = await queryOne<any>('SELECT * FROM contacts WHERE id = ?', [contact.id]);

    return NextResponse.json({
      message: 'Contact updated',
      data: {
        ...updated,
        last_interaction_at: toIsoString(updated.last_interaction_at),
        tags,
      },
    });
  } catch (error: any) {
    console.error('Update contact error:', error);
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
    if (!hasPermission(user, 'delete_contacts')) {
      return NextResponse.json(
        { message: 'Unauthorized: Permission "delete_contacts" required to delete contact records.' },
        { status: 403 }
      );
    }

    const contactId = Number(params.id);

    const contact = await queryOne<any>(
      'SELECT id FROM contacts WHERE id = ? AND tenant_id = ?',
      [contactId, user.tenant_id]
    );

    if (!contact) {
      return NextResponse.json({ message: 'Contact not found.' }, { status: 404 });
    }

    if (!(await userCanAccessContact(user, contact.id))) {
      return NextResponse.json(
        { message: 'Forbidden: You can only delete contacts you created or were allotted.' },
        { status: 403 }
      );
    }

    await execute('DELETE FROM contact_tags WHERE contact_id = ?', [contact.id]);
    await execute('DELETE FROM contacts WHERE id = ?', [contact.id]);

    return NextResponse.json({ message: 'Contact deleted successfully' });
  } catch (error: any) {
    console.error('Delete contact error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
