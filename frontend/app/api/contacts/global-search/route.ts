import { NextRequest, NextResponse } from 'next/server';
import {
  requireAuth,
  isDepartmentScopedUser,
  isSystemAdmin,
  getAdminUserIds,
  getSubordinateUserIds,
} from '@/lib/server/auth';
import { query } from '@/lib/server/db';
import { maskPhoneLast4 } from '@/lib/server/contacts';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const rawQuery = (request.nextUrl.searchParams.get('q') || '').trim();
    const cleanDigits = rawQuery.replace(/\D/g, '');
    const isPhoneOnlyQuery = cleanDigits.length > 0 && /^[+\d\s\-().]+$/.test(rawQuery);

    if (rawQuery.length < 6 || (isPhoneOnlyQuery && cleanDigits.length < 6)) {
      return NextResponse.json({ results: [], query: rawQuery });
    }

    const likeTerm = `%${rawQuery}%`;

    const whereParts: string[] = [
      'c.name LIKE ?',
      'c.company LIKE ?',
      'c.phone LIKE ?',
    ];
    const searchParams: any[] = [likeTerm, likeTerm, likeTerm];

    if (cleanDigits.length >= 6) {
      whereParts.push(
        "REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(c.phone, ' ', ''), '-', ''), '+', ''), '(', ''), ')', '') LIKE ?"
      );
      searchParams.push(`%${cleanDigits}%`);
    }

    const isAdminViewer = isSystemAdmin(user);
    const adminUserIds = isAdminViewer ? [] : await getAdminUserIds(user.tenant_id);

    const queryParams: any[] = [user.tenant_id, ...searchParams];
    let visibilityFilterSql = '';
    if (!isAdminViewer) {
      const hasAdminExclusion = adminUserIds.length > 0;
      const adminPlaceholders = adminUserIds.map(() => '?').join(',');

      const adminConvExclusion = hasAdminExclusion
        ? `AND NOT EXISTS (
             SELECT 1 FROM conversations cv_adm
             WHERE cv_adm.tenant_id = c.tenant_id
               AND cv_adm.contact_id = c.id
               AND cv_adm.assigned_user_id IN (${adminPlaceholders})
           )`
        : '';

      const adminOwnerExclusion = hasAdminExclusion
        ? `AND c.owner_id NOT IN (${adminPlaceholders})`
        : '';

      visibilityFilterSql = `
        ${adminConvExclusion}
        AND (
          EXISTS (
            SELECT 1 FROM conversations cv_assigned
            WHERE cv_assigned.tenant_id = c.tenant_id
              AND cv_assigned.contact_id = c.id
              AND cv_assigned.assigned_user_id IS NOT NULL
          )
          OR (
            c.owner_id IS NOT NULL
            ${adminOwnerExclusion}
          )
        )`;

      if (hasAdminExclusion) {
        queryParams.push(...adminUserIds, ...adminUserIds);
      }
    }

    const contacts = await query<any>(
      `SELECT c.id, c.name, c.phone, c.company, c.status, c.owner_id, c.created_by,
              uo.name AS owner_name, uo.role AS owner_role,
              uc.name AS creator_name, uc.role AS creator_role
       FROM contacts c
       LEFT JOIN users uo ON c.owner_id = uo.id
       LEFT JOIN users uc ON c.created_by = uc.id
       WHERE c.tenant_id = ?
         AND (${whereParts.join(' OR ')})
         ${visibilityFilterSql}
       ORDER BY c.last_interaction_at DESC, c.id DESC
       LIMIT 15`,
      queryParams
    );

    if (contacts.length === 0) {
      return NextResponse.json({ results: [], query: rawQuery });
    }

    const contactIds = contacts.map((c) => c.id);
    const placeholders = contactIds.map(() => '?').join(',');

    const convRows = await query<any>(
      `SELECT cv.id, cv.contact_id, cv.assigned_user_id, cv.last_message_at, cv.created_at,
              ua.name AS assigned_user_name, ua.role AS assigned_user_role
       FROM conversations cv
       LEFT JOIN users ua ON cv.assigned_user_id = ua.id
       WHERE cv.tenant_id = ? AND cv.contact_id IN (${placeholders})
       ORDER BY (cv.assigned_user_id IS NOT NULL) DESC, COALESCE(cv.last_message_at, cv.created_at) DESC, cv.id DESC`,
      [user.tenant_id, ...contactIds]
    );

    const convsByContact: Record<number, any[]> = {};
    const convIds: number[] = [];
    for (const cv of convRows) {
      convIds.push(cv.id);
      if (!convsByContact[cv.contact_id]) {
        convsByContact[cv.contact_id] = [];
      }
      convsByContact[cv.contact_id].push(cv);
    }

    const isScoped = isDepartmentScopedUser(user);
    const subordinateIdSet = isAdminViewer
      ? new Set<number>()
      : new Set(await getSubordinateUserIds(user));
    const sharedConvIdSet = new Set<number>();
    if (isScoped && convIds.length > 0) {
      const convPlaceholders = convIds.map(() => '?').join(',');
      const sharedRows = await query<{ conversation_id: number }>(
        `SELECT conversation_id FROM conversation_user WHERE user_id = ? AND conversation_id IN (${convPlaceholders})`,
        [user.id, ...convIds]
      );
      for (const sr of sharedRows) {
        sharedConvIdSet.add(Number(sr.conversation_id));
      }
    }

    const results = contacts
      .map((c) => {
        const contactConvs = convsByContact[c.id] || [];
        const userConv = contactConvs.find(
          (cv) => cv.assigned_user_id === user.id || sharedConvIdSet.has(Number(cv.id))
        );
        const conv = userConv || contactConvs[0] || null;
        const assignedUserId = conv?.assigned_user_id ?? c.owner_id ?? null;
        const assignedUserName = conv?.assigned_user_id
          ? conv.assigned_user_name
          : c.owner_id
          ? c.owner_name
          : null;
        const assignedUserRole = conv?.assigned_user_id
          ? conv.assigned_user_role
          : c.owner_id
          ? c.owner_role
          : null;

        if (!isAdminViewer && (!assignedUserId || !assignedUserName)) {
          return null;
        }

        const canAccess =
          !isScoped ||
          c.owner_id === user.id ||
          c.created_by === user.id ||
          (c.owner_id != null && subordinateIdSet.has(Number(c.owner_id))) ||
          (c.created_by != null && subordinateIdSet.has(Number(c.created_by))) ||
          Boolean(userConv) ||
          contactConvs.some(
            (cv) => cv.assigned_user_id != null && subordinateIdSet.has(Number(cv.assigned_user_id))
          );

        return {
          id: c.id,
          name: c.name,
          company: c.company || null,
          status: c.status,
          masked_phone: maskPhoneLast4(c.phone),
          assigned_user_id: assignedUserId,
          assigned_user_name: assignedUserName || 'Unassigned',
          assigned_user_role: assignedUserRole,
          conversation_id: conv?.id || null,
          can_access: canAccess,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return NextResponse.json({ results, query: rawQuery });
  } catch (error: any) {
    console.error('Global contact search error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
