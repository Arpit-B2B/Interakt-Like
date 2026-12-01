import { NextResponse } from 'next/server';
import { requireAuth, userCanAccessContact } from '@/lib/server/auth';
import { queryOne, execute, toIsoString } from '@/lib/server/db';
import { getWindowDetails } from '@/lib/server/whatsapp';

export async function POST(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const body = await request.json();
    const { contact_id } = body;

    if (!contact_id) {
      return NextResponse.json({ errors: { contact_id: ['Contact ID is required.'] } }, { status: 422 });
    }

    const contact = await queryOne<any>(
      'SELECT * FROM contacts WHERE id = ? AND tenant_id = ?',
      [contact_id, user.tenant_id]
    );

    if (!contact) {
      return NextResponse.json({ message: 'Contact not found.' }, { status: 404 });
    }

    if (!(await userCanAccessContact(user, contact.id))) {
      return NextResponse.json(
        { message: 'Forbidden: You can only message contacts you created or were allotted.' },
        { status: 403 }
      );
    }

    let conversation = await queryOne<any>(
      'SELECT * FROM conversations WHERE tenant_id = ? AND contact_id = ?',
      [user.tenant_id, contact.id]
    );

    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

    if (!conversation) {
      const res = await execute(
        `INSERT INTO conversations (tenant_id, contact_id, assigned_user_id, status, unread_count, last_message_at, created_at, updated_at)
         VALUES (?, ?, ?, 'open', 0, ?, ?, ?)`,
        [user.tenant_id, contact.id, user.id, now, now, now]
      );
      conversation = await queryOne<any>('SELECT * FROM conversations WHERE id = ?', [res.insertId]);
    }

    // Reset unread count to 0
    await execute('UPDATE conversations SET unread_count = 0 WHERE id = ?', [conversation.id]);

    const window = getWindowDetails(conversation.window_expires_at);

    // Fetch assigned user and team
    let assignedUser = null;
    if (conversation.assigned_user_id) {
      const u = await queryOne<any>(
        `SELECT u.id, u.name, u.email, u.role, u.avatar, tm.id as tm_id, tm.name as tm_name
         FROM users u
         LEFT JOIN teams tm ON u.team_id = tm.id
         WHERE u.id = ?`,
        [conversation.assigned_user_id]
      );
      if (u) {
        assignedUser = {
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          avatar: u.avatar,
          team: u.tm_id ? { id: u.tm_id, name: u.tm_name } : null,
        };
      }
    }

    return NextResponse.json({
      conversation: {
        id: conversation.id,
        status: conversation.status,
        assigned_user: assignedUser,
        shared_users: [],
        whatsapp_window: window,
      },
      customer_360: {
        id: contact.id,
        name: contact.name,
        phone: contact.phone,
        email: contact.email,
        company: contact.company,
        location: contact.location,
        status: contact.status,
        lead_score: contact.lead_score,
        lead_category: contact.lead_category,
        tags: [],
        deals: [],
        tasks: [],
      },
    });
  } catch (error: any) {
    console.error('Initiate conversation error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
