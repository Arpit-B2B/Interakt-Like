import { NextRequest, NextResponse } from 'next/server';
import {
  requireAuth,
  isSystemAdmin,
  getManagedScope,
  resolveManagerFilterUserIds,
  buildContactVisibilityConditionForIds,
  fetchActiveHierarchyUsers,
  computeSubordinatesFromUsers,
  type ActiveHierarchyUserRow,
} from '@/lib/server/auth';
import { isManagerExemptRole } from '@/lib/department';
import { query, queryOne, toIsoString } from '@/lib/server/db';
import { getDashboardQuotaAndUsage } from '@/lib/server/quota';
import { getWindowDetailsForConversations } from '@/lib/server/whatsapp';
import { APP_TIMEZONE, getTimeZoneDayRangeUtc } from '@/lib/timezone';

export const dynamic = 'force-dynamic';

function buildConversationScopeSql(
  userIds: number[] | null,
  alias = 'c'
): { sql: string; params: unknown[] } {
  if (userIds === null) {
    return { sql: '1=1', params: [] };
  }
  if (userIds.length === 0) {
    return { sql: '1=0', params: [] };
  }
  const ph = userIds.map(() => '?').join(',');
  return {
    sql: `(${alias}.assigned_user_id IN (${ph}) OR EXISTS (
      SELECT 1 FROM conversation_user cu
      WHERE cu.conversation_id = ${alias}.id AND cu.user_id IN (${ph})
    ))`,
    params: [...userIds, ...userIds],
  };
}

function isLikelyManagerUser(
  u: ActiveHierarchyUserRow,
  referencedManagerIds: Set<number>,
  leaderIds: Set<number>,
  subCount: number
): boolean {
  if (u.role === 'System Admin') return false;
  if (referencedManagerIds.has(Number(u.id)) || leaderIds.has(Number(u.id)) || subCount > 0) {
    return true;
  }
  const rl = (u.role || '').trim().toLowerCase();
  return (
    rl === 'operations head' ||
    rl === 'sales lm' ||
    rl === 'purchase lm' ||
    rl.includes('line manager') ||
    rl.endsWith(' lm') ||
    rl.includes('manager') ||
    rl.includes('leader')
  );
}

export async function GET(request: NextRequest) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const tenantId = user.tenant_id;
    const isAdminUser = isSystemAdmin(user);
    const scope = await getManagedScope(user);

    const searchParams = request.nextUrl.searchParams;
    const rawManagerId = searchParams.get('manager_id');
    const rawUserId = searchParams.get('user_id');

    const { activeUsers, ledTeams } = await fetchActiveHierarchyUsers(tenantId);
    const userById = new Map<number, ActiveHierarchyUserRow>(
      activeUsers.map((u) => [Number(u.id), u])
    );

    const authorizedSet =
      scope.visibleUserIds === null ? null : new Set<number>(scope.visibleUserIds.map(Number));

    let effectiveUserIds: number[] | null = scope.visibleUserIds;
    let mode: 'all' | 'manager' | 'user' = scope.isAdmin
      ? 'all'
      : scope.isManager
        ? 'manager'
        : 'user';
    let selectedManagerId: number | null = scope.isManager ? Number(user.id) : null;
    let selectedUserId: number | null =
      !scope.isAdmin && !scope.isManager ? Number(user.id) : null;
    let activeLabel = scope.isAdmin
      ? 'Workspace Overview'
      : scope.isManager
        ? `${user.name}'s Team`
        : user.name;

    if (rawUserId && rawUserId !== 'all') {
      const targetUid = Number(rawUserId);
      if (!Number.isInteger(targetUid) || targetUid <= 0 || !userById.has(targetUid)) {
        return NextResponse.json({ message: 'Selected user was not found.' }, { status: 422 });
      }
      if (authorizedSet && !authorizedSet.has(targetUid)) {
        return NextResponse.json(
          { message: 'Forbidden: You can only view dashboard stats for yourself or your managed team.' },
          { status: 403 }
        );
      }
      effectiveUserIds = [targetUid];
      mode = 'user';
      selectedUserId = targetUid;
      selectedManagerId = null;
      activeLabel = userById.get(targetUid)?.name || `User #${targetUid}`;
    } else if (rawManagerId && rawManagerId !== 'all') {
      const mgrFilter = await resolveManagerFilterUserIds(user, rawManagerId);
      if (!mgrFilter.authorized) {
        return NextResponse.json(
          { message: 'Forbidden: You can only filter by yourself or a manager within your hierarchy.' },
          { status: 403 }
        );
      }
      effectiveUserIds = mgrFilter.userIds;
      mode = 'manager';
      selectedManagerId = Number(rawManagerId);
      selectedUserId = null;
      const mgrUser = userById.get(selectedManagerId);
      activeLabel = mgrUser ? `${mgrUser.name}'s Team` : `Manager #${selectedManagerId}`;
    }

    const tenantTimeZone = APP_TIMEZONE;
    const todayRange = getTimeZoneDayRangeUtc(0, tenantTimeZone);
    const todayStr = todayRange.startUtc;

    const convScope = buildConversationScopeSql(effectiveUserIds, 'c');
    const contactVis = buildContactVisibilityConditionForIds(effectiveUserIds, 'c');

    const emptyFilter = Array.isArray(effectiveUserIds) && effectiveUserIds.length === 0;
    const userPh =
      Array.isArray(effectiveUserIds) && effectiveUserIds.length > 0
        ? effectiveUserIds.map(() => '?').join(',')
        : '';

    const outboundWhereSql =
      effectiveUserIds === null
        ? "m.tenant_id = ? AND m.direction = 'outbound' AND COALESCE(m.is_internal_note, 0) = 0"
        : emptyFilter
          ? '1=0'
          : `m.tenant_id = ? AND m.direction = 'outbound' AND COALESCE(m.is_internal_note, 0) = 0 AND (m.sender_id IN (${userPh}) OR (m.sender_id IS NULL AND ${convScope.sql}))`;
    const outboundScopeParams =
      effectiveUserIds === null
        ? [tenantId]
        : emptyFilter
          ? []
          : [tenantId, ...effectiveUserIds, ...convScope.params];

    // 1. WhatsApp Communication & CRM Metrics (scoped by effectiveUserIds)
    const [
      totalConvRow,
      openConvRow,
      unreadConvRow,
      unassignedConvRow,
      resolvedTodayRow,
      inboundTodayRow,
      outboundTodayRow,
      leadsRow,
      customersRow,
    ] = await Promise.all([
      queryOne<{ count: number }>(
        `SELECT COUNT(*) as count FROM conversations c WHERE c.tenant_id = ? AND ${convScope.sql}`,
        [tenantId, ...convScope.params]
      ),
      queryOne<{ count: number }>(
        `SELECT COUNT(*) as count FROM conversations c WHERE c.tenant_id = ? AND c.status = 'open' AND ${convScope.sql}`,
        [tenantId, ...convScope.params]
      ),
      queryOne<{ count: number }>(
        `SELECT COUNT(*) as count FROM conversations c WHERE c.tenant_id = ? AND c.unread_count > 0 AND ${convScope.sql}`,
        [tenantId, ...convScope.params]
      ),
      effectiveUserIds === null
        ? queryOne<{ count: number }>(
            "SELECT COUNT(*) as count FROM conversations WHERE tenant_id = ? AND status = 'open' AND assigned_user_id IS NULL",
            [tenantId]
          )
        : Promise.resolve({ count: 0 }),
      queryOne<{ count: number }>(
        `SELECT COUNT(*) as count FROM conversations c WHERE c.tenant_id = ? AND c.status = 'closed' AND c.updated_at >= ? AND ${convScope.sql}`,
        [tenantId, todayStr, ...convScope.params]
      ),
      queryOne<{ count: number }>(
        `SELECT COUNT(*) as count
         FROM messages m
         LEFT JOIN conversations c ON m.conversation_id = c.id
         WHERE m.tenant_id = ? AND m.direction = 'inbound' AND COALESCE(m.is_internal_note, 0) = 0 AND m.created_at >= ? AND ${convScope.sql}`,
        [tenantId, todayStr, ...convScope.params]
      ),
      emptyFilter
        ? Promise.resolve({ count: 0 })
        : queryOne<{ count: number }>(
            `SELECT COUNT(*) as count
             FROM messages m
             LEFT JOIN conversations c ON m.conversation_id = c.id
             WHERE ${outboundWhereSql} AND m.created_at >= ?`,
            [...outboundScopeParams, todayStr]
          ),
      queryOne<{ count: number }>(
        `SELECT COUNT(*) as count FROM contacts c WHERE c.tenant_id = ? AND c.status = 'lead' AND ${contactVis.sql}`,
        [tenantId, ...contactVis.params]
      ),
      queryOne<{ count: number }>(
        `SELECT COUNT(*) as count FROM contacts c WHERE c.tenant_id = ? AND c.status = 'customer' AND ${contactVis.sql}`,
        [tenantId, ...contactVis.params]
      ),
    ]);

    const totalConversations = Number(totalConvRow?.count || 0);
    const openConversations = Number(openConvRow?.count || 0);
    const unreadConversations = Number(unreadConvRow?.count || 0);
    const unassignedConversations = Number(unassignedConvRow?.count || 0);
    const resolvedToday = Number(resolvedTodayRow?.count || 0);
    const messagesInboundToday = Number(inboundTodayRow?.count || 0);
    const messagesOutboundToday = Number(outboundTodayRow?.count || 0);
    const totalMessagesToday = messagesInboundToday + messagesOutboundToday;

    // 2. 7-Day Activity Trends (parallel day queries)
    const dayRanges = Array.from({ length: 7 }, (_, idx) =>
      getTimeZoneDayRangeUtc(6 - idx, tenantTimeZone)
    );
    const activityTrends = await Promise.all(
      dayRanges.map(async (dayRange) => {
        const [inRow, outRow] = await Promise.all([
          queryOne<{ count: number }>(
            `SELECT COUNT(*) as count
             FROM messages m
             LEFT JOIN conversations c ON m.conversation_id = c.id
             WHERE m.tenant_id = ? AND m.direction = 'inbound' AND COALESCE(m.is_internal_note, 0) = 0 AND m.created_at >= ? AND m.created_at < ? AND ${convScope.sql}`,
            [tenantId, dayRange.startUtc, dayRange.nextDayStartUtc, ...convScope.params]
          ),
          emptyFilter
            ? Promise.resolve({ count: 0 })
            : queryOne<{ count: number }>(
                `SELECT COUNT(*) as count
                 FROM messages m
                 LEFT JOIN conversations c ON m.conversation_id = c.id
                 WHERE ${outboundWhereSql} AND m.created_at >= ? AND m.created_at < ?`,
                [...outboundScopeParams, dayRange.startUtc, dayRange.nextDayStartUtc]
              ),
        ]);

        const inCount = Number(inRow?.count || 0);
        const outCount = Number(outRow?.count || 0);
        return {
          date: dayRange.dateStr,
          label: dayRange.label,
          inbound: inCount,
          outbound: outCount,
          total: inCount + outCount,
        };
      })
    );

    // 3. Per-User & Per-Manager Aggregate Metrics
    const [
      convByUserRows,
      inboundByUserRows,
      outboundByUserRows,
      contactRows,
      convContactRows,
      sharedContactRows,
    ] = await Promise.all([
      query<{ uid: number; open_chats: number; unread_chats: number; resolved_today: number }>(
        `SELECT assigned_user_id AS uid,
                SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open_chats,
                SUM(CASE WHEN unread_count > 0 THEN 1 ELSE 0 END) AS unread_chats,
                SUM(CASE WHEN status = 'closed' AND updated_at >= ? THEN 1 ELSE 0 END) AS resolved_today
         FROM conversations
         WHERE tenant_id = ? AND assigned_user_id IS NOT NULL
         GROUP BY assigned_user_id`,
        [todayStr, tenantId]
      ),
      query<{ uid: number; inbound_today: number }>(
        `SELECT c.assigned_user_id AS uid, COUNT(*) AS inbound_today
         FROM messages m
         JOIN conversations c ON m.conversation_id = c.id
         WHERE m.tenant_id = ? AND m.direction = 'inbound' AND COALESCE(m.is_internal_note, 0) = 0
           AND m.created_at >= ? AND c.assigned_user_id IS NOT NULL
         GROUP BY c.assigned_user_id`,
        [tenantId, todayStr]
      ),
      query<{ uid: number; outbound_today: number }>(
        `SELECT m.sender_id AS uid, COUNT(*) AS outbound_today
         FROM messages m
         WHERE m.tenant_id = ? AND m.direction = 'outbound' AND COALESCE(m.is_internal_note, 0) = 0
           AND m.created_at >= ? AND m.sender_id IS NOT NULL
         GROUP BY m.sender_id`,
        [tenantId, todayStr]
      ),
      query<{ id: number; status: string; created_by: number | null; owner_id: number | null }>(
        'SELECT id, status, created_by, owner_id FROM contacts WHERE tenant_id = ?',
        [tenantId]
      ),
      query<{ contact_id: number; assigned_user_id: number }>(
        'SELECT DISTINCT contact_id, assigned_user_id FROM conversations WHERE tenant_id = ? AND assigned_user_id IS NOT NULL',
        [tenantId]
      ),
      query<{ contact_id: number; user_id: number }>(
        `SELECT DISTINCT cv.contact_id, cu.user_id
         FROM conversation_user cu
         JOIN conversations cv ON cu.conversation_id = cv.id
         WHERE cv.tenant_id = ?`,
        [tenantId]
      ),
    ]);

    const convStatsByUid = new Map<
      number,
      { open_chats: number; unread_chats: number; resolved_today: number }
    >();
    for (const r of convByUserRows) {
      convStatsByUserSet(convStatsByUid, r);
    }
    const inboundByUid = new Map<number, number>(
      inboundByUserRows.map((r) => [Number(r.uid), Number(r.inbound_today || 0)])
    );
    const outboundByUid = new Map<number, number>(
      outboundByUserRows.map((r) => [Number(r.uid), Number(r.outbound_today || 0)])
    );

    const contactStatusById = new Map<number, string>();
    const leadIdsByUid = new Map<number, Set<number>>();
    const customerIdsByUid = new Map<number, Set<number>>();

    const attachContactToUser = (uid: number | null | undefined, contactId: number, cStatus: string) => {
      const idNum = Number(uid);
      if (!Number.isInteger(idNum) || idNum <= 0) return;
      if (cStatus === 'lead') {
        if (!leadIdsByUid.has(idNum)) leadIdsByUid.set(idNum, new Set());
        leadIdsByUid.get(idNum)!.add(contactId);
      } else if (cStatus === 'customer') {
        if (!customerIdsByUid.has(idNum)) customerIdsByUid.set(idNum, new Set());
        customerIdsByUid.get(idNum)!.add(contactId);
      }
    };

    for (const c of contactRows) {
      const cid = Number(c.id);
      const st = String(c.status || 'lead');
      contactStatusById.set(cid, st);
      attachContactToUser(c.created_by, cid, st);
      attachContactToUser(c.owner_id, cid, st);
    }
    for (const cc of convContactRows) {
      const st = contactStatusById.get(Number(cc.contact_id));
      if (st) attachContactToUser(cc.assigned_user_id, Number(cc.contact_id), st);
    }
    for (const sc of sharedContactRows) {
      const st = contactStatusById.get(Number(sc.contact_id));
      if (st) attachContactToUser(sc.user_id, Number(sc.contact_id), st);
    }

    const effectiveSet =
      effectiveUserIds === null ? null : new Set<number>(effectiveUserIds.map(Number));

    const teamDistribution = activeUsers
      .filter((u) => (effectiveSet === null ? true : effectiveSet.has(Number(u.id))))
      .map((u) => {
        const uid = Number(u.id);
        const convStats = convStatsByUid.get(uid);
        const hasMgr = !isManagerExemptRole(u.role) && Boolean(u.manager_id);
        const mgrUser = hasMgr && u.manager_id ? userById.get(Number(u.manager_id)) : undefined;
        return {
          id: uid,
          name: u.name,
          role: u.role || 'User',
          email: u.email,
          department: u.team_name || null,
          manager_id: hasMgr && u.manager_id ? Number(u.manager_id) : null,
          manager_name: mgrUser?.name || null,
          open_chats: convStats?.open_chats || 0,
          unread_chats: convStats?.unread_chats || 0,
          resolved_today: convStats?.resolved_today || 0,
          inbound_today: inboundByUid.get(uid) || 0,
          messages_sent_today: outboundByUid.get(uid) || 0,
          leads: leadIdsByUid.get(uid)?.size || 0,
          customers: customerIdsByUid.get(uid)?.size || 0,
        };
      });

    // Build Manager-wise rollup across authorized managers
    const referencedManagerIds = new Set<number>(
      activeUsers
        .map((u) => u.manager_id)
        .filter((id): id is number => id !== null && Number(id) > 0)
        .map(Number)
    );
    const leaderIds = new Set<number>(
      ledTeams
        .map((t) => t.leader_id)
        .filter((id): id is number => id !== null && Number(id) > 0)
        .map(Number)
    );

    const selectableUsers = activeUsers.filter((u) =>
      authorizedSet === null ? true : authorizedSet.has(Number(u.id))
    );

    const subordinatesCache = new Map<number, number[]>();
    const getSubIdsForUser = (u: ActiveHierarchyUserRow): number[] => {
      const uid = Number(u.id);
      if (!subordinatesCache.has(uid)) {
        const subs = computeSubordinatesFromUsers(activeUsers, ledTeams, uid, u.role);
        subordinatesCache.set(
          uid,
          subs.map((s) => Number(s.id))
        );
      }
      return subordinatesCache.get(uid)!;
    };

    const selectableManagers = selectableUsers.filter((u) =>
      isLikelyManagerUser(u, referencedManagerIds, leaderIds, getSubIdsForUser(u).length)
    );

    // Determine which managers belong in the manager_wise summary table based on current filter
    let displayManagers = selectableManagers;
    if (mode === 'manager' && selectedManagerId !== null) {
      const scopeSet = new Set(effectiveUserIds || []);
      displayManagers = selectableManagers.filter(
        (m) => Number(m.id) === selectedManagerId || scopeSet.has(Number(m.id))
      );
    } else if (mode === 'user' && selectedUserId !== null) {
      const targetUser = userById.get(selectedUserId);
      const targetMgrId = targetUser?.manager_id ? Number(targetUser.manager_id) : null;
      displayManagers = selectableManagers.filter(
        (m) => Number(m.id) === selectedUserId || (targetMgrId !== null && Number(m.id) === targetMgrId)
      );
    }

    const managerWise = displayManagers.map((mgr) => {
      const mgrId = Number(mgr.id);
      const subIds = getSubIdsForUser(mgr);
      const groupIds = Array.from(new Set([mgrId, ...subIds]));

      let openChats = 0;
      let unreadChats = 0;
      let resolvedGroupToday = 0;
      let inboundGroupToday = 0;
      let outboundGroupToday = 0;
      const groupLeads = new Set<number>();
      const groupCustomers = new Set<number>();

      for (const uid of groupIds) {
        const cs = convStatsByUid.get(uid);
        if (cs) {
          openChats += cs.open_chats;
          unreadChats += cs.unread_chats;
          resolvedGroupToday += cs.resolved_today;
        }
        inboundGroupToday += inboundByUid.get(uid) || 0;
        outboundGroupToday += outboundByUid.get(uid) || 0;
        leadIdsByUid.get(uid)?.forEach((cid) => groupLeads.add(cid));
        customerIdsByUid.get(uid)?.forEach((cid) => groupCustomers.add(cid));
      }

      return {
        manager_id: mgrId,
        name: mgr.name,
        role: mgr.role || 'Manager',
        email: mgr.email,
        department: mgr.team_name || null,
        team_size: groupIds.length,
        open_chats: openChats,
        unread_chats: unreadChats,
        resolved_today: resolvedGroupToday,
        inbound_today: inboundGroupToday,
        outbound_today: outboundGroupToday,
        leads: groupLeads.size,
        customers: groupCustomers.size,
      };
    });

    // 4. Recent Conversations in scope
    const recentRows = await query<{
      id: number;
      contact_id: number;
      status: string;
      unread_count: number;
      assigned_user_id: number | null;
      last_message_at: string | Date | null;
      contact_name: string | null;
      contact_phone: string | null;
      contact_company: string | null;
      lead_score: number | null;
      assigned_user_name: string | null;
      manager_name: string | null;
      last_message_snippet: string | null;
    }>(
      `SELECT c.id, c.contact_id, c.status, c.unread_count, c.assigned_user_id, c.last_message_at,
              ct.name AS contact_name, ct.phone AS contact_phone, ct.company AS contact_company, ct.lead_score AS lead_score,
              u.name AS assigned_user_name,
              mgr.name AS manager_name,
              (SELECT m.message FROM messages m WHERE m.conversation_id = c.id AND COALESCE(m.is_internal_note, 0) = 0 ORDER BY m.id DESC LIMIT 1) AS last_message_snippet
       FROM conversations c
       JOIN contacts ct ON c.contact_id = ct.id
       LEFT JOIN users u ON c.assigned_user_id = u.id
       LEFT JOIN users mgr ON u.manager_id = mgr.id AND mgr.tenant_id = u.tenant_id
       WHERE c.tenant_id = ? AND ${convScope.sql}
       ORDER BY c.last_message_at IS NULL ASC, COALESCE(c.last_message_at, c.created_at) DESC, c.id DESC
       LIMIT 5`,
      [tenantId, ...convScope.params]
    );
    const windowMap = await getWindowDetailsForConversations(
      recentRows.map((r) => Number(r.id))
    );
    const recentConversations = recentRows.map((r) => {
      const win = windowMap[Number(r.id)];
      const windowStatus = win?.status || 'closed';
      const windowLabel = win?.is_active
        ? `${win.time_remaining_formatted} left`
        : 'Window Closed';
      return {
        id: Number(r.id),
        contact_id: Number(r.contact_id),
        contact_name: String(r.contact_name || r.contact_phone || 'Customer'),
        contact_phone: String(r.contact_phone || ''),
        contact_company: r.contact_company ? String(r.contact_company) : null,
        lead_score: Number(r.lead_score || 0),
        status: String(r.status || 'open'),
        unread_count: Number(r.unread_count || 0),
        assigned_user_id: r.assigned_user_id ? Number(r.assigned_user_id) : null,
        assigned_user_name: r.assigned_user_name ? String(r.assigned_user_name) : null,
        manager_name: r.manager_name ? String(r.manager_name) : null,
        last_message_snippet: r.last_message_snippet ? String(r.last_message_snippet) : null,
        last_message_at: toIsoString(r.last_message_at),
        window_status: windowStatus,
        window_label: windowLabel,
      };
    });

    // 5. Daily WhatsApp Messaging Quota & Scoped Admin Usage Leaderboard
    const { quota, quota_leaderboard } = await getDashboardQuotaAndUsage({
      tenantId,
      timeZone: tenantTimeZone,
      includeLeaderboard: isAdminUser,
      userIds: effectiveUserIds,
    });

    return NextResponse.json({
      scope: {
        mode,
        viewer_is_admin: isAdminUser,
        viewer_is_manager: scope.isManager,
        selected_manager_id: selectedManagerId,
        selected_user_id: selectedUserId,
        active_label: activeLabel,
        visible_user_count:
          effectiveUserIds === null ? activeUsers.length : effectiveUserIds.length,
      },
      filter_options: {
        managers: selectableManagers.map((m) => ({
          id: Number(m.id),
          name: m.name,
          role: m.role,
          department: m.team_name || null,
          member_ids: Array.from(new Set([Number(m.id), ...getSubIdsForUser(m)])),
        })),
        users: selectableUsers.map((u) => ({
          id: Number(u.id),
          name: u.name,
          role: u.role,
          department: u.team_name || null,
          manager_id:
            !isManagerExemptRole(u.role) && u.manager_id ? Number(u.manager_id) : null,
        })),
      },
      communication: {
        open_chats: openConversations,
        unread_chats: unreadConversations,
        unassigned_chats: unassignedConversations,
        resolved_today: resolvedToday,
        inbound_today: messagesInboundToday,
        outbound_today: messagesOutboundToday,
        total_messages_today: totalMessagesToday,
      },
      quota,
      ...(quota_leaderboard ? { quota_leaderboard } : {}),
      conversations: {
        total: totalConversations,
        active: openConversations,
        unread: unreadConversations,
      },
      activity_trends: activityTrends,
      manager_wise: managerWise,
      team_distribution: teamDistribution,
      recent_conversations: recentConversations,
      crm: {
        leads: Number(leadsRow?.count || 0),
        customers: Number(customersRow?.count || 0),
      },
      metrics: {
        avg_response_time: '3m 15s',
      },
    });
  } catch (error: unknown) {
    console.error('Dashboard stats error:', error);
    const message = error instanceof Error ? error.message : 'Server error';
    return NextResponse.json({ message }, { status: 500 });
  }
}

function convStatsByUserSet(
  map: Map<number, { open_chats: number; unread_chats: number; resolved_today: number }>,
  row: { uid: number; open_chats: number; unread_chats: number; resolved_today: number }
) {
  map.set(Number(row.uid), {
    open_chats: Number(row.open_chats || 0),
    unread_chats: Number(row.unread_chats || 0),
    resolved_today: Number(row.resolved_today || 0),
  });
}
