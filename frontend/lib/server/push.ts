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

export type PushEventType = 'inbound' | 'outbound' | 'failed' | 'campaign' | 'test';

export interface WebPushPayload {
  title: string;
  body: string;
  url?: string;
  conversationId?: number | null;
  tag?: string;
  icon?: string;
  badge?: string;
  eventType?: PushEventType;
  timestamp?: number;
}

export interface PushDeliveryError {
  statusCode?: number;
  endpointHost?: string;
  reason: string;
}

export interface PushDeliveryResult {
  sent: number;
  failed: number;
  removed: number;
  errors: PushDeliveryError[];
}

function stripWrappingQuotes(value: string): string {
  return value.trim().replace(/^["']|["']$/g, '').trim();
}

export function getVapidConfig(): {
  configured: boolean;
  valid: boolean;
  publicKey: string;
  privateKey: string;
  subject: string;
  error?: string;
} {
  const publicKey = stripWrappingQuotes(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY || ''
  );
  const privateKey = stripWrappingQuotes(process.env.VAPID_PRIVATE_KEY || '');
  const subject = stripWrappingQuotes(
    process.env.VAPID_SUBJECT || 'mailto:support@b2bexportsllc.com'
  );

  if (!publicKey || !privateKey) {
    return {
      configured: false,
      valid: false,
      publicKey,
      privateKey,
      subject,
      error: 'VAPID public/private keys are missing in environment variables.',
    };
  }

  try {
    const subjUrl = new URL(subject);
    if (subjUrl.protocol !== 'mailto:' && subjUrl.protocol !== 'https:') {
      return {
        configured: true,
        valid: false,
        publicKey,
        privateKey,
        subject,
        error: 'VAPID_SUBJECT must start with mailto: or https://.',
      };
    }
  } catch {
    return {
      configured: true,
      valid: false,
      publicKey,
      privateKey,
      subject,
      error: 'VAPID_SUBJECT is not a valid mailto: or https:// URL.',
    };
  }

  try {
    const pubBuf = Buffer.from(publicKey, 'base64url');
    const privBuf = Buffer.from(privateKey, 'base64url');
    if (pubBuf.length !== 65 || privBuf.length !== 32) {
      return {
        configured: true,
        valid: false,
        publicKey,
        privateKey,
        subject,
        error: 'VAPID key lengths are invalid (expected 65-byte public, 32-byte private).',
      };
    }

    const ecdh = crypto.createECDH('prime256v1');
    ecdh.setPrivateKey(privBuf);
    const derivedPub = ecdh.getPublicKey();
    if (Buffer.compare(derivedPub, pubBuf) !== 0) {
      return {
        configured: true,
        valid: false,
        publicKey,
        privateKey,
        subject,
        error: 'VAPID private key does not match NEXT_PUBLIC_VAPID_PUBLIC_KEY.',
      };
    }
  } catch (err: unknown) {
    return {
      configured: true,
      valid: false,
      publicKey,
      privateKey,
      subject,
      error: err instanceof Error ? err.message : 'Invalid VAPID EC keypair.',
    };
  }

  return {
    configured: true,
    valid: true,
    publicKey,
    privateKey,
    subject,
  };
}

let lastVapidSignature: string | null = null;
function initWebPush(): { ok: boolean; error?: string } {
  const cfg = getVapidConfig();
  if (!cfg.configured || !cfg.valid) {
    return { ok: false, error: cfg.error || 'Web Push VAPID keys are not configured.' };
  }

  const signature = `${cfg.subject}|${cfg.publicKey}|${cfg.privateKey}`;
  if (lastVapidSignature !== signature) {
    try {
      setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);
      lastVapidSignature = signature;
    } catch (err: unknown) {
      lastVapidSignature = null;
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to initialize VAPID details.',
      };
    }
  }
  return { ok: true };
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

  // Prevent stale cross-user push leaks when multiple accounts use the same browser profile.
  await execute(
    'DELETE FROM push_subscriptions WHERE endpoint_hash = ? AND (user_id != ? OR tenant_id != ?)',
    [endpointHash, input.userId, input.tenantId]
  );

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
       last_used_at = VALUES(last_used_at),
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

export async function hasPushSubscriptionForUser(input: {
  tenantId: number;
  userId: number;
  endpointHash: string;
}): Promise<boolean> {
  await ensurePushSubscriptionsTable();
  if (!/^[a-f0-9]{64}$/i.test(input.endpointHash)) {
    return false;
  }
  const row = await queryOne<{ id: number }>(
    'SELECT id FROM push_subscriptions WHERE tenant_id = ? AND user_id = ? AND endpoint_hash = ? LIMIT 1',
    [input.tenantId, input.userId, input.endpointHash.toLowerCase()]
  );
  return Boolean(row);
}

function describeWebPushFailure(err: unknown, endpoint: string): PushDeliveryError {
  const errObj = err as { statusCode?: number; body?: string; message?: string } | null;
  const statusCode = Number(errObj?.statusCode || 0) || undefined;
  const rawBody = String(errObj?.body || '').trim();
  const rawMessage = err instanceof Error ? err.message : String(errObj?.message || 'Push delivery failed');

  let endpointHost = 'push-service';
  try {
    endpointHost = new URL(endpoint).host;
  } catch {
    // Ignore malformed endpoint URL during formatting
  }

  if (statusCode === 404 || statusCode === 410) {
    return {
      statusCode,
      endpointHost,
      reason: `Subscription expired on ${endpointHost} (HTTP ${statusCode}) and was removed. Click Enable Push Alerts to re-subscribe.`,
    };
  }

  if (statusCode === 401 || statusCode === 403) {
    return {
      statusCode,
      endpointHost,
      reason: `Push service (${endpointHost}) rejected VAPID credentials (HTTP ${statusCode}${rawBody ? `: ${rawBody}` : ''}). Disable and re-enable notifications on this device.`,
    };
  }

  if (statusCode) {
    return {
      statusCode,
      endpointHost,
      reason: `Push service (${endpointHost}) returned HTTP ${statusCode}${rawBody ? `: ${rawBody}` : ''}.`,
    };
  }

  return {
    endpointHost,
    reason: `Unable to reach ${endpointHost}: ${rawMessage}`,
  };
}

export function formatPushDeliveryErrors(errors: PushDeliveryError[]): string {
  if (!errors || errors.length === 0) {
    return 'Push notification delivery failed.';
  }
  return errors[0].reason;
}

async function deliverToSubscriptions(
  subs: PushSubscriptionRow[],
  payload: WebPushPayload
): Promise<PushDeliveryResult> {
  const init = initWebPush();
  if (!init.ok) {
    return {
      sent: 0,
      failed: subs.length,
      removed: 0,
      errors: subs.length > 0 ? [{ reason: init.error || 'VAPID configuration error' }] : [],
    };
  }

  if (subs.length === 0) {
    return { sent: 0, failed: 0, removed: 0, errors: [] };
  }

  const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const normalizedPayload: WebPushPayload = {
    ...payload,
    icon: payload.icon || '/icons/icon-192x192.png',
    badge: payload.badge || '/icons/icon-192x192.png',
    timestamp: payload.timestamp || Date.now(),
  };
  const bodyStr = JSON.stringify(normalizedPayload);
  let sent = 0;
  let failed = 0;
  let removed = 0;
  const errors: PushDeliveryError[] = [];

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          bodyStr,
          {
            TTL: 3600,
            urgency: 'high',
            timeout: 8000,
          }
        );
        sent++;
        await execute('UPDATE push_subscriptions SET last_used_at = ?, updated_at = ? WHERE id = ?', [
          nowStr,
          nowStr,
          sub.id,
        ]).catch(() => {});
      } catch (err: unknown) {
        failed++;
        const described = describeWebPushFailure(err, sub.endpoint);
        errors.push(described);
        console.warn('[WebPush] Delivery failed:', described.reason);

        if (described.statusCode === 404 || described.statusCode === 410) {
          removed++;
          await execute('DELETE FROM push_subscriptions WHERE id = ?', [sub.id]).catch(() => {});
        }
      }
    })
  );

  return { sent, failed, removed, errors };
}

export async function sendPushToUser(input: {
  tenantId: number;
  userId: number;
  payload: WebPushPayload;
}): Promise<PushDeliveryResult & { subscriptionCount: number }> {
  await ensurePushSubscriptionsTable();
  const subs = await query<PushSubscriptionRow>(
    'SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE tenant_id = ? AND user_id = ?',
    [input.tenantId, input.userId]
  );
  const delivery = await deliverToSubscriptions(subs, input.payload);
  return {
    ...delivery,
    subscriptionCount: subs.length,
  };
}

/**
 * Resolves all active tenant user IDs authorized to view/act on a conversation,
 * preserving department isolation (Admin vs Sales vs Purchase).
 */
export async function getAuthorizedConversationUserIds(input: {
  tenantId: number;
  conversationId: number;
  assignedUserId: number | null;
  includeAssigners?: boolean;
  extraUserIds?: number[];
}): Promise<number[]> {
  const allowedUserIds = new Set<number>();
  let assignedScope: DepartmentScope | null = null;

  if (input.assignedUserId) {
    const assignedRow = await queryOne<{ id: number; role: string; team_name: string | null; status: string }>(
      `SELECT u.id, COALESCE(r.name, u.role) AS role, t.name AS team_name, u.status
       FROM users u
       LEFT JOIN teams t ON u.team_id = t.id
       LEFT JOIN user_roles ur ON u.id = ur.user_id
       LEFT JOIN roles r ON COALESCE(ur.role_id, u.role_id) = r.id
       WHERE u.id = ? AND u.tenant_id = ? LIMIT 1`,
      [input.assignedUserId, input.tenantId]
    );
    if (assignedRow) {
      if (assignedRow.status === 'active') {
        allowedUserIds.add(Number(assignedRow.id));
      }
      assignedScope = getUserDepartmentScope({
        role: assignedRow.role,
        team: assignedRow.team_name ? { id: 0, name: assignedRow.team_name } : null,
      });
    }

    // Team leader supervising the assigned agent via teams.leader_id
    const leaders = await query<{ leader_id: number }>(
      `SELECT DISTINCT t.leader_id
       FROM users u
       JOIN teams t ON u.team_id = t.id
       JOIN users lu ON t.leader_id = lu.id
       WHERE u.id = ? AND u.tenant_id = ? AND t.tenant_id = ?
         AND t.leader_id IS NOT NULL AND lu.status = 'active'`,
      [input.assignedUserId, input.tenantId, input.tenantId]
    );
    for (const l of leaders) {
      allowedUserIds.add(Number(l.leader_id));
    }

    // Role-based departmental Line Manager supervising the assigned agent
    if (assignedScope === 'sales' || assignedScope === 'purchase') {
      const lmKeyword = assignedScope === 'sales' ? '%sales%' : '%purchase%';
      const deptManagers = await query<{ id: number }>(
        `SELECT DISTINCT u.id
         FROM users u
         LEFT JOIN user_roles ur ON u.id = ur.user_id
         LEFT JOIN roles r ON COALESCE(ur.role_id, u.role_id) = r.id
         WHERE u.tenant_id = ? AND u.status = 'active'
           AND LOWER(COALESCE(r.name, u.role, '')) LIKE ?
           AND (
             LOWER(COALESCE(r.name, u.role, '')) LIKE '%lm%'
             OR LOWER(COALESCE(r.name, u.role, '')) LIKE '%line manager%'
             OR LOWER(COALESCE(r.name, u.role, '')) LIKE '%manager%'
           )`,
        [input.tenantId, lmKeyword]
      );
      for (const m of deptManagers) {
        allowedUserIds.add(Number(m.id));
      }
    }
  }

  // System Admins & users with view_all_chats permission in same tenant (respecting department scope)
  const adminAndGlobalRows = await query<{ id: number; role: string; team_name: string | null }>(
    `SELECT DISTINCT u.id, COALESCE(r.name, u.role) AS role, t.name AS team_name
     FROM users u
     LEFT JOIN teams t ON u.team_id = t.id
     LEFT JOIN user_roles ur ON u.id = ur.user_id
     LEFT JOIN roles r ON COALESCE(ur.role_id, u.role_id) = r.id
     LEFT JOIN role_has_permissions rhp ON r.id = rhp.role_id
     LEFT JOIN permissions p ON rhp.permission_id = p.id
     WHERE u.tenant_id = ? AND u.status = 'active'
       AND (
         COALESCE(r.name, u.role) IN ('System Admin', 'Operations Head')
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
  if (!input.assignedUserId && input.includeAssigners !== false) {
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

  if (Array.isArray(input.extraUserIds) && input.extraUserIds.length > 0) {
    const validExtraIds = input.extraUserIds.map(Number).filter((id) => id > 0);
    if (validExtraIds.length > 0) {
      const ph = validExtraIds.map(() => '?').join(',');
      const activeExtras = await query<{ id: number }>(
        `SELECT id FROM users WHERE tenant_id = ? AND status = 'active' AND id IN (${ph})`,
        [input.tenantId, ...validExtraIds]
      );
      for (const row of activeExtras) {
        allowedUserIds.add(Number(row.id));
      }
    }
  }

  return Array.from(allowedUserIds);
}

async function getSubscriptionsForUserIds(
  tenantId: number,
  userIds: number[]
): Promise<PushSubscriptionRow[]> {
  if (userIds.length === 0) return [];
  const placeholders = userIds.map(() => '?').join(',');
  return query<PushSubscriptionRow>(
    `SELECT id, endpoint, p256dh, auth
     FROM push_subscriptions
     WHERE tenant_id = ? AND user_id IN (${placeholders})`,
    [tenantId, ...userIds]
  );
}

/**
 * Sends Web Push notifications strictly to tenant users authorized to access this conversation
 * when an inbound customer WhatsApp message arrives.
 */
export async function notifyInboundWhatsAppPush(input: {
  tenantId: number;
  conversationId: number;
  assignedUserId: number | null;
  contactName: string;
  messagePreview: string;
  messageId?: number | null;
}): Promise<PushDeliveryResult> {
  if (!initWebPush().ok) return { sent: 0, failed: 0, removed: 0, errors: [] };
  await ensurePushSubscriptionsTable();

  const targetIds = await getAuthorizedConversationUserIds({
    tenantId: input.tenantId,
    conversationId: input.conversationId,
    assignedUserId: input.assignedUserId,
    includeAssigners: true,
  });
  const subs = await getSubscriptionsForUserIds(input.tenantId, targetIds);
  if (subs.length === 0) return { sent: 0, failed: 0, removed: 0, errors: [] };

  const trimmedPreview = (input.messagePreview || 'New WhatsApp message').slice(0, 140);
  const tagSuffix = input.messageId ? `msg-${input.messageId}` : String(Date.now());
  return deliverToSubscriptions(subs, {
    title: `${input.contactName} on WhatsApp`,
    body: trimmedPreview,
    url: `/inbox?conversation_id=${input.conversationId}`,
    conversationId: input.conversationId,
    tag: `bchat-in-${input.conversationId}-${tagSuffix}`,
    icon: '/icons/icon-192x192.png',
    eventType: 'inbound',
  });
}

/**
 * Sends Web Push notifications when an outbound WhatsApp message is dispatched
 * to authorized conversation stakeholders (assigned agent, shared users, managers, admins, and sender).
 */
export async function notifyOutboundWhatsAppPush(input: {
  tenantId: number;
  conversationId: number;
  messageId?: number | null;
  assignedUserId: number | null;
  senderUserId: number | null;
  senderName?: string | null;
  contactName: string;
  messageType?: string;
  messagePreview: string;
}): Promise<PushDeliveryResult> {
  if (!initWebPush().ok) return { sent: 0, failed: 0, removed: 0, errors: [] };
  await ensurePushSubscriptionsTable();

  const targetIds = await getAuthorizedConversationUserIds({
    tenantId: input.tenantId,
    conversationId: input.conversationId,
    assignedUserId: input.assignedUserId,
    includeAssigners: false,
    extraUserIds: input.senderUserId ? [input.senderUserId] : [],
  });
  const subs = await getSubscriptionsForUserIds(input.tenantId, targetIds);
  if (subs.length === 0) return { sent: 0, failed: 0, removed: 0, errors: [] };

  const cleanPreview = (
    input.messagePreview ||
    (input.messageType ? `[${input.messageType}]` : 'Message sent')
  ).slice(0, 120);
  const body = input.senderName ? `${input.senderName}: ${cleanPreview}` : cleanPreview;
  const tagSuffix = input.messageId ? `msg-${input.messageId}` : String(Date.now());

  return deliverToSubscriptions(subs, {
    title: `Sent to ${input.contactName}`,
    body,
    url: `/inbox?conversation_id=${input.conversationId}`,
    conversationId: input.conversationId,
    tag: `bchat-out-${input.conversationId}-${tagSuffix}`,
    icon: '/icons/icon-192x192.png',
    eventType: 'outbound',
  });
}

/**
 * Sends a push alert when Meta asynchronously reports an outbound message failure via webhook.
 */
export async function notifyWhatsAppStatusPushIfFailed(input: {
  tenantId: number;
  metaMessageId: string;
  errorCode?: number | string | null;
  errorTitle?: string | null;
  errorMessage?: string | null;
}): Promise<PushDeliveryResult> {
  if (!initWebPush().ok) return { sent: 0, failed: 0, removed: 0, errors: [] };
  await ensurePushSubscriptionsTable();

  const row = await queryOne<{
    message_id: number;
    conversation_id: number;
    sender_id: number | null;
    assigned_user_id: number | null;
    contact_name: string | null;
    contact_phone: string | null;
  }>(
    `SELECT m.id AS message_id, m.conversation_id, m.sender_id,
            c.assigned_user_id, co.name AS contact_name, co.phone AS contact_phone
     FROM messages m
     JOIN conversations c ON m.conversation_id = c.id
     JOIN contacts co ON c.contact_id = co.id
     WHERE m.tenant_id = ? AND m.meta_message_id = ?
     LIMIT 1`,
    [input.tenantId, input.metaMessageId]
  );

  if (!row) return { sent: 0, failed: 0, removed: 0, errors: [] };

  const targetIds = await getAuthorizedConversationUserIds({
    tenantId: input.tenantId,
    conversationId: Number(row.conversation_id),
    assignedUserId: row.assigned_user_id ? Number(row.assigned_user_id) : null,
    includeAssigners: false,
    extraUserIds: row.sender_id ? [Number(row.sender_id)] : [],
  });
  const subs = await getSubscriptionsForUserIds(input.tenantId, targetIds);
  if (subs.length === 0) return { sent: 0, failed: 0, removed: 0, errors: [] };

  const contactLabel = row.contact_name || row.contact_phone || 'Customer';
  const codePart = input.errorCode ? `#${input.errorCode}: ` : '';
  const detail = (input.errorMessage || input.errorTitle || 'Message could not be delivered by WhatsApp.').slice(0, 130);

  return deliverToSubscriptions(subs, {
    title: `Delivery failed · ${contactLabel}`,
    body: `${codePart}${detail}`,
    url: `/inbox?conversation_id=${row.conversation_id}`,
    conversationId: Number(row.conversation_id),
    tag: `bchat-fail-${row.conversation_id}-${row.message_id}`,
    icon: '/icons/icon-192x192.png',
    eventType: 'failed',
  });
}

/**
 * Sends a single summary push alert when a bulk WhatsApp campaign finishes dispatching.
 */
export async function notifyCampaignDispatchedPush(input: {
  tenantId: number;
  campaignId: number;
  sentCount: number;
  failedCount: number;
  triggeredByUserId?: number | null;
}): Promise<PushDeliveryResult> {
  if (!initWebPush().ok) return { sent: 0, failed: 0, removed: 0, errors: [] };
  await ensurePushSubscriptionsTable();

  const campaign = await queryOne<{ name: string; created_by: number | null }>(
    'SELECT name, created_by FROM campaigns WHERE id = ? AND tenant_id = ? LIMIT 1',
    [input.campaignId, input.tenantId]
  );

  const userIds = new Set<number>();
  if (campaign?.created_by) userIds.add(Number(campaign.created_by));
  if (input.triggeredByUserId) userIds.add(Number(input.triggeredByUserId));

  const adminRows = await query<{ id: number }>(
    `SELECT DISTINCT u.id
     FROM users u
     LEFT JOIN user_roles ur ON u.id = ur.user_id
     LEFT JOIN roles r ON COALESCE(ur.role_id, u.role_id) = r.id
     WHERE u.tenant_id = ? AND u.status = 'active'
       AND COALESCE(r.name, u.role) IN ('System Admin', 'Operations Head')`,
    [input.tenantId]
  );
  for (const ar of adminRows) {
    userIds.add(Number(ar.id));
  }

  const subs = await getSubscriptionsForUserIds(input.tenantId, Array.from(userIds));
  if (subs.length === 0) return { sent: 0, failed: 0, removed: 0, errors: [] };

  const campName = campaign?.name || `Campaign #${input.campaignId}`;
  return deliverToSubscriptions(subs, {
    title: `Campaign Dispatched: ${campName}`,
    body: `${input.sentCount} sent${input.failedCount > 0 ? `, ${input.failedCount} failed` : ''}.`,
    url: `/campaigns/${input.campaignId}`,
    tag: `bchat-campaign-${input.campaignId}-${Date.now()}`,
    icon: '/icons/icon-192x192.png',
    eventType: 'campaign',
  });
}
