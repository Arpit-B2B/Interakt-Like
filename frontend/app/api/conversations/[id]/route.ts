import { NextResponse } from 'next/server';
import { requireAuth, userCanAccessConversation } from '@/lib/server/auth';
import { query, queryOne, execute, toIsoString } from '@/lib/server/db';
import { getWindowDetails } from '@/lib/server/whatsapp';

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
    const conversationId = Number(params.id);

    const conversation = await queryOne<any>(
      'SELECT * FROM conversations WHERE id = ? AND tenant_id = ?',
      [conversationId, user.tenant_id]
    );

    if (!conversation) {
      return NextResponse.json({ message: 'Conversation not found.' }, { status: 404 });
    }

    const canAccess = await userCanAccessConversation(user, conversation);
    if (!canAccess) {
      return NextResponse.json(
        { message: 'Unauthorized. This conversation is not assigned to or shared with you.' },
        { status: 403 }
      );
    }

    // Mark as read
    await execute('UPDATE conversations SET unread_count = 0 WHERE id = ?', [conversation.id]);

    const contact = await queryOne<any>(
      'SELECT * FROM contacts WHERE id = ? AND tenant_id = ?',
      [conversation.contact_id, user.tenant_id]
    );

    // Fetch tags
    const tags = await query<any>(
      `SELECT t.id, t.name, t.color
       FROM contact_tags ct
       JOIN tags t ON ct.tag_id = t.id
       WHERE ct.contact_id = ?`,
      [contact?.id || 0]
    );

    // Fetch deals
    const deals = await query<any>(
      `SELECT d.*, s.name as stage_name, s.color as stage_color
       FROM deals d
       JOIN pipeline_stages s ON d.stage_id = s.id
       WHERE d.contact_id = ? AND d.tenant_id = ?`,
      [contact?.id || 0, user.tenant_id]
    );

    // Fetch tasks
    const tasks = await query<any>(
      'SELECT * FROM tasks WHERE contact_id = ? AND tenant_id = ? ORDER BY due_date ASC',
      [contact?.id || 0, user.tenant_id]
    );

    // Fetch assigned user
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

    // Fetch shared users
    const sharedUsers = await query<any>(
      `SELECT u.id, u.name, u.email, u.avatar
       FROM conversation_user cu
       JOIN users u ON cu.user_id = u.id
       WHERE cu.conversation_id = ?`,
      [conversation.id]
    );

    const window = getWindowDetails(conversation.window_expires_at);

    return NextResponse.json({
      conversation: {
        id: conversation.id,
        status: conversation.status,
        assigned_user: assignedUser,
        shared_users: sharedUsers.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          avatar: u.avatar,
        })),
        whatsapp_window: window,
      },
      customer_360: contact
        ? {
            id: contact.id,
            name: contact.name,
            phone: contact.phone,
            email: contact.email,
            company: contact.company,
            location: contact.location,
            status: contact.status,
            lead_score: contact.lead_score,
            lead_category: contact.lead_category,
            opt_in_status: contact.opt_in_status || 'opted_in',
            opt_in_source: contact.opt_in_source || null,
            opt_in_updated_at: toIsoString(contact.opt_in_updated_at),
            opt_out_reason: contact.opt_out_reason || null,
            tags,
            deals: deals.map((d) => ({
              ...d,
              stage: { id: d.stage_id, name: d.stage_name, color: d.stage_color },
            })),
            tasks,
          }
        : null,
    });
  } catch (error: any) {
    console.error('Conversation show error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
