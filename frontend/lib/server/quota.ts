import { query, queryOne } from './db';
import { getConnectedWhatsAppAccount } from './whatsapp';
import { QuotaInfo, QuotaLeaderboard, QuotaLeaderboardEntry } from '@/lib/types';
import { APP_TIMEZONE, getTimeZonePeriodStartUtc, toUtcSqlDatetime } from '@/lib/timezone';

interface CachedMetaQuota {
  fetchedAt: number;
  phoneNumber: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
  tierCode: string | null;
  dailyLimit: number | null;
  isUnlimited: boolean;
}

const META_QUOTA_CACHE_TTL_MS = 3 * 60 * 1000;

function getMetaQuotaCache(): Map<number, CachedMetaQuota> {
  const g = globalThis as unknown as { __ineraktMetaQuotaCache?: Map<number, CachedMetaQuota> };
  if (!g.__ineraktMetaQuotaCache) {
    g.__ineraktMetaQuotaCache = new Map<number, CachedMetaQuota>();
  }
  return g.__ineraktMetaQuotaCache;
}

export function clearMetaQuotaCache(tenantId?: number) {
  const cache = getMetaQuotaCache();
  if (typeof tenantId === 'number') {
    cache.delete(tenantId);
  } else {
    cache.clear();
  }
}

export function parseMetaMessagingLimitTier(tierCode?: string | null): {
  dailyLimit: number | null;
  isUnlimited: boolean;
} {
  if (!tierCode) {
    return { dailyLimit: null, isUnlimited: false };
  }

  const normalized = String(tierCode).trim().toUpperCase();
  if (normalized.includes('UNLIMITED')) {
    return { dailyLimit: null, isUnlimited: true };
  }

  const knownTiers: Record<string, number> = {
    TIER_250: 250,
    TIER_500: 500,
    TIER_1K: 1000,
    TIER_2K: 2000,
    TIER_10K: 10000,
    TIER_100K: 100000,
  };
  if (normalized in knownTiers) {
    return { dailyLimit: knownTiers[normalized], isUnlimited: false };
  }

  const tierMatch = normalized.match(/^TIER_(\d+)([KM])?$/);
  if (tierMatch) {
    const base = parseInt(tierMatch[1], 10);
    const suffix = tierMatch[2];
    const multiplier = suffix === 'M' ? 1_000_000 : suffix === 'K' ? 1_000 : 1;
    return { dailyLimit: base * multiplier, isUnlimited: false };
  }

  if (/^\d+$/.test(normalized)) {
    return { dailyLimit: parseInt(normalized, 10), isUnlimited: false };
  }

  return { dailyLimit: null, isUnlimited: false };
}

export const getTimezonePeriodStartUtc = getTimeZonePeriodStartUtc;

async function fetchMetaPhoneQuota(tenantId: number): Promise<{
  connected: boolean;
  phoneNumber: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
  tierCode: string | null;
  dailyLimit: number | null;
  isUnlimited: boolean;
  error: string | null;
}> {
  const account = await getConnectedWhatsAppAccount(tenantId);
  if (!account || account.status !== 'connected' || !account.phone_number_id || !account.access_token) {
    return {
      connected: false,
      phoneNumber: account?.display_phone_number || null,
      verifiedName: null,
      qualityRating: null,
      tierCode: null,
      dailyLimit: null,
      isUnlimited: false,
      error: null,
    };
  }

  const cache = getMetaQuotaCache();
  const cached = cache.get(tenantId);
  if (cached && Date.now() - cached.fetchedAt < META_QUOTA_CACHE_TTL_MS) {
    return {
      connected: true,
      phoneNumber: cached.phoneNumber || account.display_phone_number || null,
      verifiedName: cached.verifiedName,
      qualityRating: cached.qualityRating,
      tierCode: cached.tierCode,
      dailyLimit: cached.dailyLimit,
      isUnlimited: cached.isUnlimited,
      error: null,
    };
  }

  try {
    const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(account.phone_number_id)}?fields=verified_name,display_phone_number,quality_rating,whatsapp_business_manager_messaging_limit,messaging_limit_tier`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${account.access_token}`,
      },
      signal: AbortSignal.timeout(5000),
    });

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok || data?.error) {
      return {
        connected: true,
        phoneNumber: account.display_phone_number || null,
        verifiedName: null,
        qualityRating: null,
        tierCode: null,
        dailyLimit: null,
        isUnlimited: false,
        error: data?.error?.message || `Meta API HTTP ${res.status}`,
      };
    }

    const tierCode: string | null =
      data.whatsapp_business_manager_messaging_limit || data.messaging_limit_tier || null;
    const { dailyLimit, isUnlimited } = parseMetaMessagingLimitTier(tierCode);
    const verifiedName: string | null = data.verified_name || null;
    const qualityRating: string | null = data.quality_rating || null;
    const phoneNumber: string | null =
      data.display_phone_number || account.display_phone_number || null;

    cache.set(tenantId, {
      fetchedAt: Date.now(),
      phoneNumber,
      verifiedName,
      qualityRating,
      tierCode,
      dailyLimit,
      isUnlimited,
    });

    return {
      connected: true,
      phoneNumber,
      verifiedName,
      qualityRating,
      tierCode,
      dailyLimit,
      isUnlimited,
      error: null,
    };
  } catch (err: any) {
    return {
      connected: true,
      phoneNumber: account.display_phone_number || null,
      verifiedName: null,
      qualityRating: null,
      tierCode: null,
      dailyLimit: null,
      isUnlimited: false,
      error: err?.message || 'Failed to fetch Meta messaging tier',
    };
  }
}

async function queryPeriodLeaderboard(
  tenantId: number,
  startUtc: string,
  userIds?: number[] | null
): Promise<QuotaLeaderboardEntry[]> {
  if (Array.isArray(userIds) && userIds.length === 0) {
    return [];
  }
  const hasUserFilter = Array.isArray(userIds) && userIds.length > 0;
  const userFilterSql = hasUserFilter
    ? `AND u.id IN (${userIds.map(() => '?').join(',')})`
    : '';
  const queryParams = hasUserFilter
    ? [tenantId, startUtc, tenantId, ...userIds]
    : [tenantId, startUtc, tenantId];

  const rows = await query<any>(
    `SELECT
       u.id,
       u.name,
       u.email,
       u.role,
       t.name AS department,
       COALESCE(stats.total_sent, 0) AS total_sent,
       COALESCE(stats.template_messages, 0) AS template_messages,
       COALESCE(stats.unique_quota_used, 0) AS unique_quota_used,
       COALESCE(stats.reply_messages, 0) AS reply_messages
     FROM users u
     LEFT JOIN teams t ON u.team_id = t.id
     LEFT JOIN (
       SELECT
         m.sender_id,
         COUNT(*) AS total_sent,
         SUM(CASE WHEN m.message_type = 'template' THEN 1 ELSE 0 END) AS template_messages,
         COUNT(DISTINCT CASE WHEN m.message_type = 'template' THEN m.conversation_id ELSE NULL END) AS unique_quota_used,
         SUM(CASE WHEN m.message_type != 'template' THEN 1 ELSE 0 END) AS reply_messages
       FROM messages m
       WHERE m.tenant_id = ?
         AND m.sender_id IS NOT NULL
         AND m.direction = 'outbound'
         AND m.is_internal_note = 0
         AND (m.status IS NULL OR m.status != 'failed')
         AND m.created_at >= ?
       GROUP BY m.sender_id
     ) stats ON stats.sender_id = u.id
     WHERE u.tenant_id = ? AND u.status = 'active' ${userFilterSql}
     ORDER BY total_sent DESC, unique_quota_used DESC, u.name ASC
     LIMIT 10`,
    queryParams
  );

  return rows.map((row: any) => ({
    id: Number(row.id),
    name: String(row.name || 'User'),
    email: String(row.email || ''),
    role: String(row.role || ''),
    department: row.department ? String(row.department) : null,
    total_sent: Number(row.total_sent || 0),
    template_messages: Number(row.template_messages || 0),
    unique_quota_used: Number(row.unique_quota_used || 0),
    reply_messages: Number(row.reply_messages || 0),
  }));
}

export async function getDashboardQuotaAndUsage(params: {
  tenantId: number;
  timeZone?: string | null;
  includeLeaderboard: boolean;
  userIds?: number[] | null;
}): Promise<{
  quota: QuotaInfo;
  quota_leaderboard?: QuotaLeaderboard;
}> {
  const { tenantId, includeLeaderboard, userIds = null } = params;

  const rolling24hStartUtc = toUtcSqlDatetime(new Date(Date.now() - 24 * 60 * 60 * 1000));
  const dayStartUtc = getTimezonePeriodStartUtc(APP_TIMEZONE, 'day');

  const isFiltered = Array.isArray(userIds);
  const emptyFiltered = isFiltered && userIds.length === 0;
  const senderFilterSql =
    isFiltered && !emptyFiltered
      ? `AND (m.sender_id IN (${userIds.map(() => '?').join(',')}) OR (m.sender_id IS NULL AND c.assigned_user_id IN (${userIds.map(() => '?').join(',')})))`
      : '';
  const senderFilterParams =
    isFiltered && !emptyFiltered ? [...userIds, ...userIds] : [];

  const [meta, rollingRow, scopedTemplatesRow, todayRow] = await Promise.all([
    fetchMetaPhoneQuota(tenantId),
    queryOne<{ unique_conversations: number; total_templates: number }>(
      `SELECT
         COUNT(DISTINCT m.conversation_id) AS unique_conversations,
         COUNT(*) AS total_templates
       FROM messages m
       WHERE m.tenant_id = ?
         AND m.direction = 'outbound'
         AND m.is_internal_note = 0
         AND m.message_type = 'template'
         AND (m.status IS NULL OR m.status != 'failed')
         AND m.created_at >= ?`,
      [tenantId, rolling24hStartUtc]
    ),
    isFiltered
      ? emptyFiltered
        ? Promise.resolve({ total_templates: 0 })
        : queryOne<{ total_templates: number }>(
            `SELECT COUNT(*) AS total_templates
             FROM messages m
             LEFT JOIN conversations c ON m.conversation_id = c.id
             WHERE m.tenant_id = ?
               AND m.direction = 'outbound'
               AND m.is_internal_note = 0
               AND m.message_type = 'template'
               AND (m.status IS NULL OR m.status != 'failed')
               AND m.created_at >= ?
               ${senderFilterSql}`,
            [tenantId, rolling24hStartUtc, ...senderFilterParams]
          )
      : Promise.resolve(null),
    emptyFiltered
      ? Promise.resolve({ count: 0 })
      : queryOne<{ count: number }>(
          `SELECT COUNT(*) AS count
           FROM messages m
           LEFT JOIN conversations c ON m.conversation_id = c.id
           WHERE m.tenant_id = ?
             AND m.direction = 'outbound'
             AND m.is_internal_note = 0
             AND (m.status IS NULL OR m.status != 'failed')
             AND m.created_at >= ?
             ${senderFilterSql}`,
          [tenantId, dayStartUtc, ...senderFilterParams]
        ),
  ]);

  const used24h = Number(rollingRow?.unique_conversations || 0);
  const templatesSent24h =
    scopedTemplatesRow !== null
      ? Number(scopedTemplatesRow?.total_templates || 0)
      : Number(rollingRow?.total_templates || 0);
  const outboundToday = Number(todayRow?.count || 0);

  const remaining24h = meta.isUnlimited
    ? null
    : meta.dailyLimit !== null
      ? Math.max(0, meta.dailyLimit - used24h)
      : null;

  const quota: QuotaInfo = {
    connected: meta.connected,
    phone_number: meta.phoneNumber,
    verified_name: meta.verifiedName,
    quality_rating: meta.qualityRating,
    tier_code: meta.tierCode,
    daily_limit: meta.dailyLimit,
    is_unlimited: meta.isUnlimited,
    used_24h: used24h,
    remaining_24h: remaining24h,
    templates_sent_24h: templatesSent24h,
    outbound_today: outboundToday,
    error: meta.error,
  };

  if (!includeLeaderboard) {
    return { quota };
  }

  const monthStartUtc = getTimezonePeriodStartUtc(APP_TIMEZONE, 'month');
  const yearStartUtc = getTimezonePeriodStartUtc(APP_TIMEZONE, 'year');

  const [day, month, year] = await Promise.all([
    queryPeriodLeaderboard(tenantId, dayStartUtc, userIds),
    queryPeriodLeaderboard(tenantId, monthStartUtc, userIds),
    queryPeriodLeaderboard(tenantId, yearStartUtc, userIds),
  ]);

  return {
    quota,
    quota_leaderboard: {
      day,
      month,
      year,
    },
  };
}
