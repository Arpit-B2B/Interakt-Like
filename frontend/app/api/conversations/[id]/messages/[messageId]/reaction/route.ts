import { NextResponse } from 'next/server';
import { requireAuth, userCanAccessConversation } from '@/lib/server/auth';
import { queryOne, execute, parseJson, toIsoString } from '@/lib/server/db';
import { sendMetaReaction } from '@/lib/server/whatsapp';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: { id: string; messageId: string } }
) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const conversationId = Number(params.id);
    const messageId = Number(params.messageId);

    const conversation = await queryOne<any>(
      `SELECT c.*, co.phone as contact_phone
       FROM conversations c
       JOIN contacts co ON c.contact_id = co.id
       WHERE c.id = ? AND c.tenant_id = ?`,
      [conversationId, user.tenant_id]
    );

    if (!conversation) {
      return NextResponse.json({ message: 'Conversation not found.' }, { status: 404 });
    }

    const canAccess = await userCanAccessConversation(user, conversation);
    if (!canAccess) {
      return NextResponse.json({ message: 'Unauthorized.' }, { status: 403 });
    }

    const message = await queryOne<any>(
      'SELECT * FROM messages WHERE id = ? AND conversation_id = ? AND tenant_id = ? LIMIT 1',
      [messageId, conversationId, user.tenant_id]
    );

    if (!message) {
      return NextResponse.json({ message: 'Message not found.' }, { status: 404 });
    }

    const body = await request.json();
    const targetEmoji = (body.emoji || '').trim();

    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const meta: any = parseJson(message.metadata, {});
    let reactions: any[] = meta.reactions || [];

    // Toggle logic: if user already reacted with this exact emoji, remove it; else add/update
    const existingIndex = reactions.findIndex(
      (r: any) => r.from === 'agent' && r.user_id === user.id
    );

    let activeEmoji = targetEmoji;

    if (existingIndex >= 0) {
      if (!targetEmoji || reactions[existingIndex].emoji === targetEmoji) {
        // Remove reaction
        reactions.splice(existingIndex, 1);
        activeEmoji = '';
      } else {
        // Change reaction emoji
        reactions[existingIndex] = {
          emoji: targetEmoji,
          from: 'agent',
          user_id: user.id,
          name: user.name,
          at: now,
        };
      }
    } else if (targetEmoji) {
      reactions.push({
        emoji: targetEmoji,
        from: 'agent',
        user_id: user.id,
        name: user.name,
        at: now,
      });
    }

    meta.reactions = reactions;

    await execute('UPDATE messages SET metadata = ?, updated_at = ? WHERE id = ?', [
      JSON.stringify(meta),
      now,
      message.id,
    ]);

    // Dispatch reaction to customer on WhatsApp if message has Meta ID
    if (message.meta_message_id && conversation.contact_phone) {
      try {
        await sendMetaReaction({
          tenantId: user.tenant_id,
          toPhone: conversation.contact_phone,
          metaMessageId: message.meta_message_id,
          emoji: activeEmoji,
        });
      } catch (metaErr) {
        console.warn('Meta reaction sync warning:', metaErr);
      }
    }

    const updated = await queryOne<any>(
      `SELECT m.*, u.id as u_id, u.name as u_name, u.avatar as u_avatar
       FROM messages m
       LEFT JOIN users u ON m.sender_id = u.id
       WHERE m.id = ?`,
      [message.id]
    );

    return NextResponse.json({
      success: true,
      data: {
        id: updated.id,
        tenant_id: updated.tenant_id,
        conversation_id: updated.conversation_id,
        sender_id: updated.sender_id,
        direction: updated.direction,
        message_type: updated.message_type,
        message: updated.message,
        status: updated.status,
        meta_message_id: updated.meta_message_id,
        is_internal_note: Boolean(updated.is_internal_note),
        metadata: parseJson(updated.metadata, null),
        created_at: toIsoString(updated.created_at),
        sender: updated.u_id
          ? {
              id: updated.u_id,
              name: updated.u_name,
              avatar: updated.u_avatar,
            }
          : null,
      },
    });
  } catch (err: any) {
    console.error('Reaction error:', err);
    return NextResponse.json({ message: err.message || 'Server error' }, { status: 500 });
  }
}
