import { NextRequest, NextResponse } from 'next/server';
import {
  requireAuth,
  hasPermission,
  isLineManager,
  isSystemAdmin,
  isDepartmentScopedUser,
  getSubordinateUserIds,
  resolveManagerFilterUserIds,
  canAssignChats,
} from '@/lib/server/auth';
import { query, queryOne, toIsoString, parseJson } from '@/lib/server/db';
import { getWindowDetailsForConversations } from '@/lib/server/whatsapp';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user, tenant } = authOrResponse;
    const searchParams = request.nextUrl.searchParams;

    const page = Math.max(1, Number(searchParams.get('page') || 1));
    const perPage = 25;
    const offset = (page - 1) * perPage;

    const search = searchParams.get('search');
    const status = searchParams.get('status');
    const unread = searchParams.get('unread') === 'true' || searchParams.get('unread') === '1';
    const assignedToMe =
      searchParams.get('assigned_to_me') === 'true' || searchParams.get('assigned_to_me') === '1';
    const unassigned =
      searchParams.get('unassigned') === 'true' || searchParams.get('unassigned') === '1';

    // Line Manager Scope: personal | team
    const chatScope =
      searchParams.get('chat_scope') ||
      (searchParams.get('team_chats') === '1'
        ? 'team'
        : searchParams.get('personal_chats') === '1'
        ? 'personal'
        : null);

    const subordinateIdParam = searchParams.get('subordinate_id')
      ? Number(searchParams.get('subordinate_id'))
      : null;
    const managerIdParam = searchParams.get('manager_id');

    const tenantSettings = tenant?.settings || {};
    const allowPhoneSearch = tenantSettings.allow_phone_search !== false;

    const isAdminUser = isSystemAdmin(user);
    const lineManager = await isLineManager(user);
    const scopedUser = isDepartmentScopedUser(user);
    const hasViewAll = isAdminUser || (!scopedUser && hasPermission(user, 'view_all_chats'));
    const canAssign = isAdminUser || (!scopedUser && canAssignChats(user));
    const canSearchPhone = hasViewAll || lineManager || allowPhoneSearch;

    const subordinateIds = lineManager ? await getSubordinateUserIds(user) : [];

    // Security check for Team Chats scope: strictly for Line Managers (Sales LM, Purchase LM)
    if (chatScope === 'team') {
      if (!lineManager) {
        return NextResponse.json(
          { message: 'Unauthorized: Team chats are only accessible to Line Managers.' },
          { status: 403 }
        );
      }
      if (subordinateIds.length === 0) {
        return NextResponse.json({
          data: [],
          current_page: 1,
          per_page: perPage,
          total: 0,
          last_page: 1,
          stats: { personal_count: 0, team_count: 0 },
        });
      }
    }

    // Unassigned queue security check
    if (unassigned) {
      if (!hasViewAll && !canAssign) {
        return NextResponse.json(
          { message: 'Unauthorized: Unassigned chat queue is restricted to System Admin and authorized administrators.' },
          { status: 403 }
        );
      }
    }

    const whereClauses: string[] = ['c.tenant_id = ?'];
    const whereParams: any[] = [user.tenant_id];

    // Partitioning by Admin or Line Manager scope
    if (isAdminUser) {
      if (unassigned) {
        whereClauses.push('c.assigned_user_id IS NULL');
      } else if (assignedToMe) {
        whereClauses.push('c.assigned_user_id = ?');
        whereParams.push(user.id);
      } else if (managerIdParam && managerIdParam !== 'all') {
        const mgrFilter = await resolveManagerFilterUserIds(user, managerIdParam);
        if (!mgrFilter.authorized || (mgrFilter.userIds && mgrFilter.userIds.length === 0)) {
          return NextResponse.json({
            data: [],
            current_page: page,
            per_page: perPage,
            total: 0,
            last_page: 1,
            stats: { personal_count: 0, team_count: 0 },
          });
        }
        if (mgrFilter.userIds && mgrFilter.userIds.length > 0) {
          whereClauses.push(`c.assigned_user_id IN (${mgrFilter.userIds.map(() => '?').join(',')})`);
          whereParams.push(...mgrFilter.userIds);
        }
      }
      // otherwise System Admin views all tenant chats
    } else if (lineManager) {
      if (chatScope === 'team') {
        if (subordinateIdParam) {
          if (!subordinateIds.includes(subordinateIdParam)) {
            return NextResponse.json({
              data: [],
              current_page: 1,
              per_page: perPage,
              total: 0,
              last_page: 1,
              stats: { personal_count: 0, team_count: 0 },
            });
          }
          whereClauses.push('c.assigned_user_id = ?');
          whereParams.push(subordinateIdParam);
        } else {
          const placeholders = subordinateIds.map(() => '?').join(',');
          whereClauses.push(`c.assigned_user_id IN (${placeholders})`);
          whereParams.push(...subordinateIds);
        }
      } else {
        // Line Manager Personal Chats (or default)
        whereClauses.push('c.assigned_user_id = ?');
        whereParams.push(user.id);
      }
    } else {
      // Regular Agents (Sales Exec, Purchase Exec) only view their assigned chats
      whereClauses.push('c.assigned_user_id = ?');
      whereParams.push(user.id);
    }

    if (unassigned) {
      whereClauses.push('c.assigned_user_id IS NULL');
    }

    if (status) {
      whereClauses.push('c.status = ?');
      whereParams.push(status);
    }

    if (unread) {
      whereClauses.push('c.unread_count > 0');
    }

    if (search) {
      if (canSearchPhone) {
        whereClauses.push('(ct.name LIKE ? OR ct.company LIKE ? OR ct.phone LIKE ?)');
        whereParams.push(`%${search}%`, `%${search}%`, `%${search}%`);
      } else {
        whereClauses.push('(ct.name LIKE ? OR ct.company LIKE ?)');
        whereParams.push(`%${search}%`, `%${search}%`);
      }
    }

    const whereSql = whereClauses.join(' AND ');

    // Total count for pagination
    const countRow = await queryOne<{ total: number }>(
      `SELECT COUNT(*) as total
       FROM conversations c
       JOIN contacts ct ON c.contact_id = ct.id
       WHERE ${whereSql}`,
      whereParams
    );
    const total = countRow?.total || 0;
    const lastPage = Math.max(1, Math.ceil(total / perPage));

    // Fetch conversations page
    const rows = await query<any>(
      `SELECT c.id, c.tenant_id, c.contact_id, c.assigned_user_id, c.status,
              c.last_message_at, c.window_expires_at, c.unread_count,
              ct.id as ct_id, ct.name as ct_name, ct.phone as ct_phone, ct.company as ct_company,
              ct.lead_score as ct_lead_score, ct.lead_category as ct_lead_category,
              COALESCE(ct.opt_in_status, 'opted_in') as ct_opt_in_status,
              ct.opt_out_reason as ct_opt_out_reason,
              u.id as u_id, u.name as u_name, u.email as u_email, u.role as u_role, u.avatar as u_avatar,
              tm.id as tm_id, tm.name as tm_name
       FROM conversations c
       JOIN contacts ct ON c.contact_id = ct.id
       LEFT JOIN users u ON c.assigned_user_id = u.id
       LEFT JOIN teams tm ON u.team_id = tm.id
       WHERE ${whereSql}
       ORDER BY c.last_message_at IS NULL ASC, COALESCE(c.last_message_at, c.created_at) DESC, c.id DESC
       LIMIT ? OFFSET ?`,
      [...whereParams, perPage, offset]
    );

    const convIds = rows.map((r) => r.id);
    const contactIds = rows.map((r) => r.ct_id);

    // Fetch tags for these contacts
    let tagsByContact: Record<number, any[]> = {};
    if (contactIds.length > 0) {
      const tagRows = await query<any>(
        `SELECT ct.contact_id, t.id, t.name, t.color
         FROM contact_tags ct
         JOIN tags t ON ct.tag_id = t.id
         WHERE ct.contact_id IN (${contactIds.map(() => '?').join(',')})`,
        contactIds
      );
      for (const tr of tagRows) {
        if (!tagsByContact[tr.contact_id]) tagsByContact[tr.contact_id] = [];
        tagsByContact[tr.contact_id].push({ id: tr.id, name: tr.name, color: tr.color });
      }
    }

    // Fetch shared users for these conversations
    let sharedUsersByConv: Record<number, any[]> = {};
    if (convIds.length > 0) {
      const sharedRows = await query<any>(
        `SELECT cu.conversation_id, u.id, u.name, u.email, u.avatar
         FROM conversation_user cu
         JOIN users u ON cu.user_id = u.id
         WHERE cu.conversation_id IN (${convIds.map(() => '?').join(',')})`,
        convIds
      );
      for (const sr of sharedRows) {
        if (!sharedUsersByConv[sr.conversation_id]) sharedUsersByConv[sr.conversation_id] = [];
        sharedUsersByConv[sr.conversation_id].push({
          id: sr.id,
          name: sr.name,
          email: sr.email,
          avatar: sr.avatar,
        });
      }
    }

    // Fetch latest message for each conversation
    let lastMessagesByConv: Record<number, any> = {};
    if (convIds.length > 0) {
      const msgRows = await query<any>(
        `SELECT m1.conversation_id, m1.message, m1.direction, m1.message_type, m1.created_at
         FROM messages m1
         INNER JOIN (
           SELECT conversation_id, MAX(id) as max_id
           FROM messages
           WHERE conversation_id IN (${convIds.map(() => '?').join(',')})
           GROUP BY conversation_id
         ) m2 ON m1.id = m2.max_id`,
        convIds
      );
      for (const mr of msgRows) {
        lastMessagesByConv[mr.conversation_id] = {
          body: mr.message,
          direction: mr.direction,
          message_type: mr.message_type,
          created_at: toIsoString(mr.created_at),
        };
      }
    }

    const windowMap = await getWindowDetailsForConversations(convIds);

    const transformedData = rows.map((conv) => {
      const windowDetails = windowMap[conv.id];
      const lastMsg = lastMessagesByConv[conv.id] || null;

      return {
        id: conv.id,
        contact: {
          id: conv.ct_id,
          name: conv.ct_name,
          phone: conv.ct_phone,
          company: conv.ct_company,
          lead_score: conv.ct_lead_score,
          lead_category: conv.ct_lead_category,
          opt_in_status: conv.ct_opt_in_status || 'opted_in',
          opt_out_reason: conv.ct_opt_out_reason || null,
          tags: tagsByContact[conv.ct_id] || [],
        },
        assigned_user: conv.u_id
          ? {
              id: conv.u_id,
              name: conv.u_name,
              email: conv.u_email,
              role: conv.u_role,
              avatar: conv.u_avatar,
              team: conv.tm_id ? { id: conv.tm_id, name: conv.tm_name } : null,
            }
          : null,
        shared_users: sharedUsersByConv[conv.id] || [],
        status: conv.status,
        unread_count: conv.unread_count,
        last_message: lastMsg,
        last_message_at: toIsoString(conv.last_message_at),
        whatsapp_window: windowDetails,
      };
    });

    let personalTotal = 0;
    let teamTotal = 0;

    if (lineManager) {
      const pCount = await queryOne<{ count: number }>(
        `SELECT COUNT(*) as count FROM conversations c WHERE c.tenant_id = ? AND c.assigned_user_id = ?`,
        [user.tenant_id, user.id]
      );
      personalTotal = Number(pCount?.count || 0);

      if (subordinateIds.length > 0) {
        const tCount = await queryOne<{ count: number }>(
          `SELECT COUNT(*) as count FROM conversations c WHERE c.tenant_id = ? AND c.assigned_user_id IN (${subordinateIds.map(() => '?').join(',')})`,
          [user.tenant_id, ...subordinateIds]
        );
        teamTotal = Number(tCount?.count || 0);
      }
    }

    return NextResponse.json({
      data: transformedData,
      current_page: page,
      per_page: perPage,
      total,
      last_page: lastPage,
      stats: {
        personal_count: personalTotal,
        team_count: teamTotal,
      },
    });
  } catch (error: any) {
    console.error('Conversations index error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
