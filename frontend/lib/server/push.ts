import crypto from 'crypto';
import { setVapidDetails, sendNotification } from 'web-push';
import { query, queryOne, execute } from '@/lib/server/db';
import { getUserDepartmentScope, type DepartmentScope } from '@/lib/server/auth';

interface PushSubscriptionRow {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface WebPushPayload {
  title: string;
  body: string;
  url?: string;
  conversationId?: number | null;
  tag?: string;
  icon?: string;
}

export function getVapidConfig(): {
  configured: boolean;
  publicKey: string;
  privateKey: string;
  subject: string;
} {
  const publicKey = (
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
    process.env.VAPID_PUBLIC_KEY ||
    ''
  ).trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:support@b2bexportsllc.com').trim();

  return {
    configured: Boolean(publicKey && privateKey),
    publicKey,
    privateKey,
    subject,
  };
}

let vapidConfigured = false;
function initWebPush(): boolean {
  const cfg = getVapidConfig();
  if (!cfg.configured) return false;
  if (!vapidConfigured) {
    setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);
    vapidConfigured = true;
  }
  return true;
}

export async function ensurePushSubscriptionsTable(): Promise<void> {
  const g = globalThis as typeof globalThis & { __ineraktPushTableReady?: boolean };
  if (g.__ineraktPushTableReady) return;

  await execute(`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      tenant_id BIGINT UNSIGNED NOT NULL,
      user_id BIGINT UNSIGNED NOT NULL,
      endpoint TEXT NOT NULL,
      endpoint_hash CHAR(64) NOT NULL,
      p256dh VARCHAR(512) NOT NULL,
      auth VARCHAR(255) NOT NULL,
      user_agent VARCHAR(255) NULL,
      last_used_at DATETIME NULL,
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      UNIQUE KEY uq_push_user_endpoint (user_id, endpoint_hash),
      KEY idx_push_tenant_user (tenant_id, user_id),
      CONSTRAINT fk_push_subscriptions_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
      CONSTRAINT fk_push_subscriptions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  g.__ineraktPushTableReady = true;
}

export function hashEndpoint(endpoint: string): string {
  return crypto.createHash('sha256').update(endpoint).digest('hex');
}

export async function savePushSubscription(input: {
  tenantId: number;
  userId: number;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string | null;
}): Promise<void> {
  await ensurePushSubscriptionsTable();
  const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const endpointHash = hashEndpoint(input.endpoint);
  const ua = input.userAgent ? input.userAgent.slice(0, 250) : null;

  await execute(
    `INSERT INTO push_subscriptions
      (tenant_id, user_id, endpoint, endpoint_hash, p256dh, auth, user_agent, last_used_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       tenant_id = VALUES(tenant_id),
       endpoint = VALUES(endpoint),
       p256dh = VALUES(p256dh),
       auth = VALUES(auth),
       user_agent = VALUES(user_agent),
       updated_at = VALUES(updated_at)`,
    [
      input.tenantId,
      input.userId,
      input.endpoint,
      endpointHash,
      input.p256dh,
      input.auth,
      ua,
      nowStr,
      nowStr,
      nowStr,
    ]
  );
}

export async function removePushSubscription(input: {
  tenantId: number;
  userId: number;
  endpoint?: string | null;
}): Promise<void> {
  await ensurePushSubscriptionsTable();
  if (input.endpoint) {
    await execute(
      'DELETE FROM push_subscriptions WHERE tenant_id = ? AND user_id = ? AND endpoint_hash = ?',
      [input.tenantId, input.userId, hashEndpoint(input.endpoint)]
    );
    return;
  }
  await execute('DELETE FROM push_subscriptions WHERE tenant_id = ? AND user_id = ?', [
    input.tenantId,
    input.userId,
  ]);
}

async function deliverToSubscriptions(
  subs: PushSubscriptionRow[],
  payload: WebPushPayload
): Promise<{ sent: number; failed: number; removed: number }> {
  if (!initWebPush() || subs.length === 0) {
    return { sent: 0, failed: 0, removed: 0 };
  }

  const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const bodyStr = JSON.stringify(payload);
  let sent = 0;
  let failed = 0;
  let removed = 0;

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          bodyStr,
          { TTL: 3600 }
        );
        sent++;
        await execute('UPDATE push_subscriptions SET last_used_at = ?, updated_at = ? WHERE id = ?', [
          nowStr,
          nowStr,
          sub.id,
        ]).catch(() => {});
      } catch (err: unknown) {
        failed++;
        const statusCode = Number((err as { statusCode?: number } | null)?.statusCode || 0);
        // Remove permanently invalid/expired push endpoints
        if (statusCode === 404 || statusCode === 410) {
          removed++;
          await execute('DELETE FROM push_subscriptions WHERE id = ?', [sub.id]).catch(() => {});
        }
      }
    })
  );

  return { sent, failed, removed };
}

export async function sendPushToUser(input: {
  tenantId: number;
  userId: number;
  payload: WebPushPayload;
}): Promise<{ sent: number; failed: number; removed: number }> {
  await ensurePushSubscriptionsTable();
  const subs = await query<PushSubscriptionRow>(
    'SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE tenant_id = ? AND user_id = ?',
    [input.tenantId, input.userId]
  );
  return deliverToSubscriptions(subs, input.payload);
}

/**
 * Sends Web Push notifications strictly to tenant users authorized to access this conversation.
 */
export async function notifyInboundWhatsAppPush(input: {
  tenantId: number;
  conversationId: number;
  assignedUserId: number | null;
  contactName: string;
  messagePreview: string;
}): Promise<void> {
  if (!initWebPush()) return;
  await ensurePushSubscriptionsTable();

  const allowedUserIds = new Set<number>();
  let assignedScope: DepartmentScope | null = null;

  if (input.assignedUserId) {
    allowedUserIds.add(Number(input.assignedUserId));

    const assignedRow = await queryOne<{ role: string; team_name: string | null }>(
      `SELECT u.role, t.name AS team_name
       FROM users u
       LEFT JOIN teams t ON u.team_id = t.id
       WHERE u.id = ? AND u.tenant_id = ? LIMIT 1`,
      [input.assignedUserId, input.tenantId]
    );
    if (assignedRow) {
      assignedScope = getUserDepartmentScope({
        role: assignedRow.role,
        team: assignedRow.team_name ? { id: 0, name: assignedRow.team_name } : null,
      });
    }

    // Team leader supervising the assigned agent
    const leaders = await query<{ leader_id: number }>(
      `SELECT DISTINCT t.leader_id
       FROM users u
       JOIN teams t ON u.team_id = t.id
       WHERE u.id = ? AND u.tenant_id = ? AND t.tenant_id = ? AND t.leader_id IS NOT NULL`,
      [input.assignedUserId, input.tenantId, input.tenantId]
    );
    for (const l of leaders) {
      allowedUserIds.add(Number(l.leader_id));
    }
  }

  // System Admins & users with view_all_chats permission in same tenant (respecting department scope)
  const adminAndGlobalRows = await query<{ id: number; role: string; team_name: string | null }>(
    `SELECT DISTINCT u.id, u.role, t.name AS team_name
     FROM users u
     LEFT JOIN teams t ON u.team_id = t.id
     LEFT JOIN user_roles ur ON u.id = ur.user_id
     LEFT JOIN roles r ON COALESCE(ur.role_id, u.role_id) = r.id
     LEFT JOIN role_has_permissions rhp ON r.id = rhp.role_id
     LEFT JOIN permissions p ON rhp.permission_id = p.id
     WHERE u.tenant_id = ? AND u.status = 'active'
       AND (
         u.role = 'System Admin'
         OR r.name = 'System Admin'
         OR p.name = 'view_all_chats'
       )`,
    [input.tenantId]
  );
  for (const row of adminAndGlobalRows) {
    const scope = getUserDepartmentScope({
      role: row.role,
      team: row.team_name ? { id: 0, name: row.team_name } : null,
    });
    if (scope === 'admin' || !assignedScope || scope === assignedScope) {
      allowedUserIds.add(Number(row.id));
    }
  }

  // Shared conversation users
  const sharedRows = await query<{ user_id: number }>(
    `SELECT cu.user_id
     FROM conversation_user cu
     JOIN users u ON cu.user_id = u.id
     WHERE cu.conversation_id = ? AND u.tenant_id = ? AND u.status = 'active'`,
    [input.conversationId, input.tenantId]
  );
  for (const sr of sharedRows) {
    allowedUserIds.add(Number(sr.user_id));
  }

  // If unassigned, notify users allowed to assign chats
  if (!input.assignedUserId) {
    const assignRows = await query<{ id: number }>(
      `SELECT DISTINCT u.id
       FROM users u
       LEFT JOIN user_roles ur ON u.id = ur.user_id
       JOIN role_has_permissions rhp ON COALESCE(ur.role_id, u.role_id) = rhp.role_id
       JOIN permissions p ON rhp.permission_id = p.id
       WHERE u.tenant_id = ? AND u.status = 'active' AND p.name = 'assign_chats'`,
      [input.tenantId]
    );
    for (const ar of assignRows) {
      allowedUserIds.add(Number(ar.id));
    }
  }

  const targetIds = Array.from(allowedUserIds);
  if (targetIds.length === 0) return;

  const placeholders = targetIds.map(() => '?').join(',');
  const subs = await query<PushSubscriptionRow>(
    `SELECT id, endpoint, p256dh, auth
     FROM push_subscriptions
     WHERE tenant_id = ? AND user_id IN (${placeholders})`,
    [input.tenantId, ...targetIds]
  );

  if (subs.length === 0) return;

  const trimmedPreview = (input.messagePreview || 'New WhatsApp message').slice(0, 140);
  await deliverToSubscriptions(subs, {
    title: `${input.contactName} on WhatsApp`,
    body: trimmedPreview,
    url: `/inbox?conversation_id=${input.conversationId}`,
    conversationId: input.conversationId,
    tag: `bchat-conv-${input.conversationId}`,
    icon: '/icons/icon-192x192.png',
  });
}
