import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, userCanAccessConversation } from '@/lib/server/auth';
import { query, parseJson, toIsoString } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const searchParams = request.nextUrl.searchParams;
    const conversationIdParam = searchParams.get('conversation_id');
    const search = (searchParams.get('search') || '').trim().toLowerCase();

    const whereClauses: string[] = [
      'm.tenant_id = ?',
      'm.metadata LIKE ?',
    ];
    const whereParams: any[] = [user.tenant_id, '%"is_starred":true%'];

    if (conversationIdParam) {
      whereClauses.push('m.conversation_id = ?');
      whereParams.push(Number(conversationIdParam));
    }

    const rows = await query<any>(
      `SELECT m.*,
              c.assigned_user_id as conv_assigned_user_id,
              co.id as co_id, co.name as co_name, co.phone as co_phone, co.company as co_company,
              u.id as u_id, u.name as u_name, u.avatar as u_avatar
       FROM messages m
       JOIN conversations c ON m.conversation_id = c.id
       JOIN contacts co ON c.contact_id = co.id
       LEFT JOIN users u ON m.sender_id = u.id
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY m.created_at DESC, m.id DESC
       LIMIT 200`,
      whereParams
    );

    const accessCache = new Map<number, boolean>();
    const filteredRows: any[] = [];

    for (const r of rows) {
      const meta = parseJson<Record<string, any> | null>(r.metadata, null);
      if (!meta || meta.is_starred !== true || meta.is_deleted) continue;
      if (Array.isArray(meta.deleted_for_users) && meta.deleted_for_users.includes(user.id)) {
        continue;
      }

      if (search) {
        const hay = `${r.message || ''} ${r.co_name || ''} ${r.co_phone || ''} ${r.co_company || ''}`.toLowerCase();
        if (!hay.includes(search)) continue;
      }

      let canAccess = accessCache.get(r.conversation_id);
      if (canAccess === undefined) {
        canAccess = await userCanAccessConversation(user, {
          id: r.conversation_id,
          assigned_user_id: r.conv_assigned_user_id,
        });
        accessCache.set(r.conversation_id, canAccess);
      }

      if (canAccess) {
        filteredRows.push({ row: r, meta });
      }
    }

    const msgIds = filteredRows.map((x) => x.row.id);
    const attachmentsByMsg: Record<number, any[]> = {};
    if (msgIds.length > 0) {
      const attachRows = await query<any>(
        `SELECT * FROM message_attachments WHERE message_id IN (${msgIds.map(() => '?').join(',')})`,
        msgIds
      );
      for (const a of attachRows) {
        if (!attachmentsByMsg[a.message_id]) attachmentsByMsg[a.message_id] = [];
        attachmentsByMsg[a.message_id].push({
          id: a.id,
          message_id: a.message_id,
          file_name: a.file_name,
          file_path: a.file_path,
          file_type: a.file_type,
          file_size: a.file_size,
        });
      }
    }

    const data = filteredRows.map(({ row: r, meta }) => ({
      id: r.id,
      conversation_id: r.conversation_id,
      direction: r.direction,
      message_type: r.message_type,
      message: r.message,
      created_at: toIsoString(r.created_at),
      starred_at: toIsoString(meta.starred_at),
      starred_by: meta.starred_by || null,
      contact: {
        id: r.co_id,
        name: r.co_name,
        phone: r.co_phone,
        company: r.co_company || null,
      },
      sender: r.u_id
        ? { id: r.u_id, name: r.u_name, avatar: r.u_avatar }
        : null,
      attachments: attachmentsByMsg[r.id] || [],
    }));

    return NextResponse.json({
      data,
      total: data.length,
    });
  } catch (err: any) {
    console.error('Fetch starred messages error:', err);
    return NextResponse.json({ message: err.message || 'Server error' }, { status: 500 });
  }
}
