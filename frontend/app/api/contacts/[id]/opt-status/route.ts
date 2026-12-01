import { NextResponse } from 'next/server';
import { requireAuth, hasPermission, userCanAccessContact } from '@/lib/server/auth';
import { queryOne, execute, toIsoString } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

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
    const contact = await queryOne<any>(
      'SELECT id, name FROM contacts WHERE id = ? AND tenant_id = ?',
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

    const body = await request.json();
    const status = body?.opt_in_status;
    if (!['opted_in', 'opted_out', 'pending'].includes(status)) {
      return NextResponse.json({ message: 'Invalid opt_in_status value.' }, { status: 422 });
    }

    const reason =
      status === 'opted_out'
        ? (typeof body.opt_out_reason === 'string' && body.opt_out_reason.trim()) ||
          `Manually opted out by ${user.name}`
        : null;
    const source =
      (typeof body.opt_in_source === 'string' && body.opt_in_source.trim()) ||
      `Manual (${user.name})`;

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    await execute(
      `UPDATE contacts
       SET opt_in_status = ?,
           opt_in_source = ?,
           opt_in_updated_at = ?,
           opt_out_reason = ?,
           updated_at = ?
       WHERE id = ? AND tenant_id = ?`,
      [status, source, nowStr, reason, nowStr, contact.id, user.tenant_id]
    );

    return NextResponse.json({
      success: true,
      data: {
        id: contact.id,
        opt_in_status: status,
        opt_in_source: source,
        opt_in_updated_at: toIsoString(nowStr),
        opt_out_reason: reason,
      },
    });
  } catch (error: any) {
    console.error('Update contact opt-status error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
