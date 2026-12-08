import fs from 'fs';
import path from 'path';
import { query, queryOne, execute, toIsoString, parseJson } from './db';
import { decryptSecret, verifyHmacSha256Signature } from './crypto';
import { APP_TIMEZONE, formatIsoInTimeZone } from '@/lib/timezone';
import type { WhatsAppTemplateButton, WhatsAppTemplateHeader } from '@/lib/types';
import {
  buildStoredMessageError,
  formatWhatsAppErrorLine,
  resolveWhatsAppError,
  type ResolvedWhatsAppError,
} from '@/lib/whatsappErrors';
import { notifyInboundWhatsAppPush, notifyWhatsAppStatusPushIfFailed } from './push';

export interface WhatsAppWindowDetails {
  is_active: boolean;
  status: 'active' | 'expiring_soon' | 'closed';
  seconds_remaining: number;
  time_remaining_formatted: string;
  warning: string | null;
  can_send_freeform: boolean;
  expires_at: string | null;
}

export function getWindowDetails(windowExpiresAt: string | null | undefined): WhatsAppWindowDetails {
  if (!windowExpiresAt) {
    return {
      is_active: false,
      status: 'closed',
      seconds_remaining: 0,
      time_remaining_formatted: '0m',
      warning: '24-Hour Window Closed. Only approved WhatsApp templates can be sent.',
      can_send_freeform: false,
      expires_at: null,
    };
  }

  const normalizedIso = toIsoString(windowExpiresAt) || windowExpiresAt;
  const expiresTime = new Date(normalizedIso).getTime();
  const now = Date.now();

  if (now >= expiresTime) {
    return {
      is_active: false,
      status: 'closed',
      seconds_remaining: 0,
      time_remaining_formatted: '0m',
      warning: '24-Hour Window Closed. Only approved WhatsApp templates can be sent.',
      can_send_freeform: false,
      expires_at: formatIsoInTimeZone(new Date(expiresTime), APP_TIMEZONE) || new Date(expiresTime).toISOString(),
    };
  }

  const diffInSeconds = Math.floor((expiresTime - now) / 1000);
  const hours = Math.floor(diffInSeconds / 3600);
  const minutes = Math.floor((diffInSeconds % 3600) / 60);

  const formatted = hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
  const isExpiringSoon = diffInSeconds <= 1800; // 30 mins

  return {
    is_active: true,
    status: isExpiringSoon ? 'expiring_soon' : 'active',
    seconds_remaining: diffInSeconds,
    time_remaining_formatted: formatted,
    warning: isExpiringSoon
      ? `Window expires in ${formatted}. Send pending messages or quotations soon.`
      : null,
    can_send_freeform: true,
    expires_at: formatIsoInTimeZone(new Date(expiresTime), APP_TIMEZONE) || new Date(expiresTime).toISOString(),
  };
}

export function deriveInboundWindowExpiry(lastInboundAt: string | Date | null | undefined): string | null {
  if (!lastInboundAt) return null;
  const iso = toIsoString(lastInboundAt);
  if (!iso) return null;
  const ts = new Date(iso).getTime();
  if (isNaN(ts)) return null;
  return new Date(ts + 24 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');
}

export async function getConversationWindowDetails(
  conversationId: number
): Promise<{ expiresAt: string | null; details: WhatsAppWindowDetails }> {
  const row = await queryOne<{ last_inbound_at: string | null }>(
    `SELECT MAX(created_at) AS last_inbound_at
     FROM messages
     WHERE conversation_id = ?
       AND direction = 'inbound'
       AND COALESCE(is_internal_note, 0) = 0`,
    [conversationId]
  );
  const expiresAt = deriveInboundWindowExpiry(row?.last_inbound_at);
  return {
    expiresAt,
    details: getWindowDetails(expiresAt),
  };
}

export async function getWindowDetailsForConversations(
  conversationIds: number[]
): Promise<Record<number, WhatsAppWindowDetails>> {
  const map: Record<number, WhatsAppWindowDetails> = {};
  if (conversationIds.length === 0) return map;

  const placeholders = conversationIds.map(() => '?').join(',');
  const rows = await query<{ conversation_id: number; last_inbound_at: string | null }>(
    `SELECT conversation_id, MAX(created_at) AS last_inbound_at
     FROM messages
     WHERE conversation_id IN (${placeholders})
       AND direction = 'inbound'
       AND COALESCE(is_internal_note, 0) = 0
     GROUP BY conversation_id`,
    conversationIds
  );

  const byConvId: Record<number, string | null> = {};
  for (const r of rows) {
    byConvId[Number(r.conversation_id)] = deriveInboundWindowExpiry(r.last_inbound_at);
  }

  for (const id of conversationIds) {
    map[id] = getWindowDetails(byConvId[id] || null);
  }
  return map;
}

export function parseMetaAppSecretList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  for (const part of raw.split(/[,\r\n]+/)) {
    const trimmed = part.trim();
    if (trimmed) seen.add(trimmed);
  }
  return Array.from(seen);
}

export function verifyMetaWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  additionalSecrets: string[] = []
): { valid: boolean; status: number; reason?: string } {
  const secretSet = new Set<string>();
  for (const secret of additionalSecrets) {
    for (const part of parseMetaAppSecretList(secret)) {
      secretSet.add(part);
    }
  }
  for (const envVal of [
    process.env.META_APP_SECRET,
    process.env.WHATSAPP_APP_SECRET,
    process.env.META_APP_SECRETS,
  ]) {
    for (const part of parseMetaAppSecretList(envVal)) {
      secretSet.add(part);
    }
  }

  const candidateSecrets = Array.from(secretSet);

  if (candidateSecrets.length === 0) {
    if (process.env.NODE_ENV !== 'production' && process.env.WHATSAPP_ALLOW_UNSIGNED_WEBHOOKS === 'true') {
      console.warn(
        'WHATSAPP_ALLOW_UNSIGNED_WEBHOOKS=true is enabled in non-production mode; skipping X-Hub-Signature-256 check.'
      );
      return { valid: true, status: 200 };
    }
    return {
      valid: false,
      status: 503,
      reason: 'META_APP_SECRET is not configured on the server or WhatsApp account.',
    };
  }

  if (!signatureHeader) {
    return {
      valid: false,
      status: 401,
      reason: 'Missing X-Hub-Signature-256 header.',
    };
  }

  const matched = candidateSecrets.some((secret) =>
    verifyHmacSha256Signature(rawBody, signatureHeader, secret)
  );

  if (!matched) {
    return {
      valid: false,
      status: 401,
      reason: 'Invalid X-Hub-Signature-256 signature.',
    };
  }

  return { valid: true, status: 200 };
}

/**
 * Fetch and decrypt the active WhatsApp Cloud API credentials for a tenant.
 */
export async function getConnectedWhatsAppAccount(tenantId: number): Promise<{
  id: number;
  tenant_id: number;
  phone_number_id: string;
  whatsapp_business_account_id: string | null;
  display_phone_number: string | null;
  access_token: string;
  webhook_verify_token: string | null;
  status: string;
} | null> {
  const account = await queryOne<any>(
    "SELECT id, tenant_id, phone_number_id, whatsapp_business_account_id, display_phone_number, encrypted_access_token, webhook_verify_token, status FROM whatsapp_accounts WHERE tenant_id = ? AND status = 'connected' LIMIT 1",
    [tenantId]
  );

  if (!account) return null;

  return {
    ...account,
    access_token: decryptSecret(account.encrypted_access_token),
  };
}

export async function verifyMetaWebhook(
  mode: string | null,
  token: string | null,
  challenge: string | null
): Promise<string | null> {
  const defaultVerifyToken = (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim();

  if (defaultVerifyToken && mode === 'subscribe' && token === defaultVerifyToken) {
    return challenge;
  }

  if (token) {
    const account = await queryOne<any>(
      'SELECT id FROM whatsapp_accounts WHERE webhook_verify_token = ? LIMIT 1',
      [token]
    );
    if (account && mode === 'subscribe') {
      return challenge;
    }
  }

  return null;
}

/**
 * Derive public origin from reverse proxy headers (Nginx/Caddy) or request URL.
 */
export function getRequestBaseUrl(request: Request): string {
  const forwardedHost = request.headers.get('x-forwarded-host') || request.headers.get('host');
  const forwardedProto = request.headers.get('x-forwarded-proto') || 'https';
  if (forwardedHost) {
    const cleanHost = forwardedHost.split(',')[0].trim();
    const cleanProto = forwardedProto.split(',')[0].trim();
    const proto = cleanHost.startsWith('localhost') || cleanHost.startsWith('127.0.0.1') ? 'http' : cleanProto;
    return `${proto}://${cleanHost}`.replace(/\/$/, '');
  }
  try {
    return new URL(request.url).origin.replace(/\/$/, '');
  } catch {
    return '';
  }
}

/**
 * Resolve a local /storage/... or /samples/... path to a public HTTPS URL using NEXT_PUBLIC_APP_URL or request origin.
 */
export async function resolvePublicMediaUrl(
  filePathOrUrl: string,
  baseUrlOverride?: string
): Promise<string> {
  if (!filePathOrUrl) return filePathOrUrl;
  if (filePathOrUrl.startsWith('http://') || filePathOrUrl.startsWith('https://')) {
    return filePathOrUrl;
  }
  const normalizedPath = filePathOrUrl.startsWith('/') ? filePathOrUrl : `/${filePathOrUrl}`;
  const configuredBase = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    baseUrlOverride ||
    ''
  )
    .trim()
    .replace(/\/$/, '');

  if (configuredBase) {
    return `${configuredBase}${normalizedPath}`;
  }

  throw new Error(
    'Public application URL is not configured. Set NEXT_PUBLIC_APP_URL (e.g. https://your-domain.com) in your environment.'
  );
}

const EXT_TO_MIME: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.txt': 'text/plain',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.mp4': 'video/mp4',
  '.3gp': 'video/3gpp',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.aac': 'audio/aac',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.amr': 'audio/amr',
  '.opus': 'audio/opus',
};

const metaAppIdCache = new Map<string, string>();

export function inferMediaMimeType(fileNameOrPath: string, providedMime?: string | null): string {
  if (providedMime && providedMime.includes('/')) {
    return providedMime.split(';')[0].trim().toLowerCase();
  }
  const cleanName = fileNameOrPath.split('?')[0].split('#')[0];
  const ext = path.extname(cleanName).toLowerCase();
  return EXT_TO_MIME[ext] || 'application/octet-stream';
}

async function readPublicMediaBuffer({
  localFilePath,
  mimeType,
  fileName,
}: {
  localFilePath: string;
  mimeType?: string;
  fileName?: string;
}): Promise<{ buffer: Buffer; fileName: string; mimeType: string }> {
  const publicRoot = path.resolve(process.cwd(), 'public');
  const rel = localFilePath.replace(/^\/+/, '');
  const resolvedFile = path.resolve(publicRoot, rel);
  if (!resolvedFile.startsWith(publicRoot + path.sep)) {
    throw new Error('Invalid media file path.');
  }

  const buffer = await fs.promises.readFile(resolvedFile);
  const resolvedName = fileName || path.basename(resolvedFile);
  const resolvedMime = inferMediaMimeType(resolvedName, mimeType);
  return { buffer, fileName: resolvedName, mimeType: resolvedMime };
}

/**
 * Resolve Meta App ID from env or Graph API /app endpoint using the active access token.
 */
async function resolveMetaAppId(accessToken: string): Promise<{ appId?: string; error?: string }> {
  const envAppId = (process.env.META_APP_ID || process.env.WHATSAPP_APP_ID || '').trim();
  if (envAppId) return { appId: envAppId };

  const cacheKey = accessToken.slice(-24);
  const cached = metaAppIdCache.get(cacheKey);
  if (cached) return { appId: cached };

  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/app?access_token=${encodeURIComponent(accessToken)}`
    );
    const data = await res.json();
    if (!res.ok || data.error || !data.id) {
      return {
        error:
          data.error?.message ||
          'Unable to resolve Meta App ID automatically. Set META_APP_ID in .env.local.',
      };
    }
    const appId = String(data.id);
    metaAppIdCache.set(cacheKey, appId);
    return { appId };
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Failed to look up Meta App ID.' };
  }
}

/**
 * Upload a sample media file (local /public file or HTTPS URL) via Meta's Resumable Upload API
 * (`/{app-id}/uploads`) to obtain the `4::...` `header_handle` required by `/message_templates`.
 */
export async function uploadTemplateMediaSampleHandle({
  accessToken,
  localFilePath,
  externalUrl,
  mimeType,
  fileName,
}: {
  accessToken: string;
  localFilePath?: string | null;
  externalUrl?: string | null;
  mimeType?: string | null;
  fileName?: string | null;
}): Promise<{ success: boolean; handle?: string; error?: string }> {
  try {
    let buffer: Buffer;
    let resolvedName = (fileName || '').trim();
    let resolvedMime = (mimeType || '').trim();

    if (localFilePath) {
      const localData = await readPublicMediaBuffer({
        localFilePath,
        mimeType: resolvedMime || undefined,
        fileName: resolvedName || undefined,
      });
      buffer = localData.buffer;
      resolvedName = localData.fileName;
      resolvedMime = localData.mimeType;
    } else if (externalUrl && /^https?:\/\//i.test(externalUrl)) {
      const fileRes = await fetch(externalUrl);
      if (!fileRes.ok) {
        return {
          success: false,
          error: `Failed to download sample media URL (${fileRes.status} ${fileRes.statusText}).`,
        };
      }
      const arrBuf = await fileRes.arrayBuffer();
      if (arrBuf.byteLength === 0) {
        return { success: false, error: 'Downloaded sample media URL is empty (0 bytes).' };
      }
      if (arrBuf.byteLength > 50 * 1024 * 1024) {
        return { success: false, error: 'Sample media file exceeds 50 MB limit.' };
      }
      buffer = Buffer.from(arrBuf);
      const urlPathName = (() => {
        try {
          return path.basename(new URL(externalUrl).pathname);
        } catch {
          return '';
        }
      })();
      resolvedName = resolvedName || urlPathName || 'template_sample';
      resolvedMime = inferMediaMimeType(
        resolvedName,
        resolvedMime || fileRes.headers.get('content-type')
      );
    } else {
      return { success: false, error: 'Sample media file path or valid HTTP(S) URL is required.' };
    }

    const { appId, error: appErr } = await resolveMetaAppId(accessToken);
    if (!appId) {
      return { success: false, error: appErr || 'Meta App ID could not be determined.' };
    }

    const sessionParams = new URLSearchParams({
      file_name: resolvedName,
      file_length: String(buffer.length),
      file_type: resolvedMime,
      access_token: accessToken,
    });
    const sessionRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(appId)}/uploads?${sessionParams.toString()}`,
      { method: 'POST' }
    );
    const sessionData = await sessionRes.json();
    if (!sessionRes.ok || sessionData.error || !sessionData.id) {
      return {
        success: false,
        error:
          sessionData.error?.error_user_msg ||
          sessionData.error?.message ||
          'Failed to start Meta resumable upload session for template media.',
      };
    }

    const uploadRes = await fetch(
      `https://graph.facebook.com/v21.0/${sessionData.id}`,
      {
        method: 'POST',
        headers: {
          Authorization: `OAuth ${accessToken}`,
          file_offset: '0',
        },
        body: new Uint8Array(buffer),
      }
    );
    const uploadData = await uploadRes.json();
    if (!uploadRes.ok || uploadData.error || !uploadData.h) {
      return {
        success: false,
        error:
          uploadData.error?.error_user_msg ||
          uploadData.error?.message ||
          'Meta resumable upload succeeded without returning a media handle.',
      };
    }

    return { success: true, handle: String(uploadData.h) };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Template media upload error.' };
  }
}

export function extractOrderedTemplateVariables(text: string): string[] {
  const matches = text.match(/{{(\d+)}}/g) || [];
  const nums = Array.from(new Set(matches.map((m) => m.replace(/[{}]/g, ''))));
  return nums.sort((a, b) => Number(a) - Number(b));
}

export async function buildMetaTemplateComponents({
  accessToken,
  header,
  body,
  footer,
  buttons,
  sampleValues,
}: {
  accessToken: string;
  header: WhatsAppTemplateHeader | null | undefined;
  body: string;
  footer?: string | null;
  buttons?: WhatsAppTemplateButton[] | null;
  sampleValues?: Record<string, string> | null;
}): Promise<{
  success: boolean;
  components?: Record<string, unknown>[];
  resolvedHeader?: WhatsAppTemplateHeader | null;
  error?: string;
  validationErrors?: Record<string, string[]>;
}> {
  const components: Record<string, unknown>[] = [];
  let resolvedHeader: WhatsAppTemplateHeader | null = header ? { ...header } : null;

  if (header && header.type && header.type !== 'NONE') {
    const headerFormat = String(header.type).toUpperCase();

    if (headerFormat === 'TEXT' && header.text) {
      const headerVars = extractOrderedTemplateVariables(String(header.text));
      const sampleVal =
        (header.sample_value && String(header.sample_value).trim()) ||
        (header.example?.header_text?.[0] && String(header.example.header_text[0]).trim()) ||
        '';

      if (headerVars.length > 0 && !sampleVal) {
        return {
          success: false,
          error: `Sample value is required for header variable {{${headerVars[0]}}}.`,
          validationErrors: {
            header: [`Sample value is required for header variable {{${headerVars[0]}}}.`],
          },
        };
      }

      const textHeaderComp: Record<string, unknown> = {
        type: 'HEADER',
        format: 'TEXT',
        text: String(header.text).trim(),
      };
      if (headerVars.length > 0 && sampleVal) {
        const exampleObj = { header_text: [sampleVal] };
        textHeaderComp.example = exampleObj;
        resolvedHeader = { ...resolvedHeader, example: exampleObj };
      }
      components.push(textHeaderComp);
    } else if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerFormat)) {
      const sampleMediaPath = (header.sample_media_path || header.file_path || '').trim();
      const sampleUrl = (header.sample_url || header.url || '').trim();
      const existingHandle = Array.isArray(header.example?.header_handle)
        ? String(header.example.header_handle[0] || '').trim()
        : '';

      let finalHandle = '';
      if (sampleMediaPath || sampleUrl) {
        const upRes = await uploadTemplateMediaSampleHandle({
          accessToken,
          localFilePath: sampleMediaPath || null,
          externalUrl: sampleMediaPath ? null : sampleUrl,
          mimeType: header.sample_media_mime || header.mime_type || null,
          fileName: header.sample_media_name || header.file_name || null,
        });
        if (!upRes.success || !upRes.handle) {
          return {
            success: false,
            error: upRes.error || `Failed to upload sample ${headerFormat.toLowerCase()} to Meta.`,
            validationErrors: {
              header_sample: [
                upRes.error || `Failed to upload sample ${headerFormat.toLowerCase()} to Meta.`,
              ],
            },
          };
        }
        finalHandle = upRes.handle;
      } else if (existingHandle && existingHandle.startsWith('4:')) {
        finalHandle = existingHandle;
      } else {
        const msg = `Sample ${headerFormat.toLowerCase()} file or URL is required by Meta to create a ${headerFormat} header template.`;
        return {
          success: false,
          error: msg,
          validationErrors: { header_sample: [msg] },
        };
      }

      const mediaExample = { header_handle: [finalHandle] };
      resolvedHeader = { ...resolvedHeader, example: mediaExample };
      components.push({
        type: 'HEADER',
        format: headerFormat,
        example: mediaExample,
      });
    }
  }

  if (body) {
    const bodyComp: Record<string, unknown> = {
      type: 'BODY',
      text: body,
    };
    const bodyVars = extractOrderedTemplateVariables(body);
    if (bodyVars.length > 0 && sampleValues) {
      const orderedSamples = bodyVars.map((v) => String(sampleValues[v] || '').trim());
      if (orderedSamples.every((s) => s.length > 0)) {
        bodyComp.example = { body_text: [orderedSamples] };
      }
    }
    components.push(bodyComp);
  }

  if (footer && footer.trim()) {
    components.push({
      type: 'FOOTER',
      text: footer.trim(),
    });
  }

  if (buttons && Array.isArray(buttons) && buttons.length > 0) {
    const metaButtons = buttons.map((btn: WhatsAppTemplateButton) => {
      const btnType = String(btn.type || '').toUpperCase();
      if (btnType === 'URL') {
        const rawUrl = String(btn.url || '').trim();
        const urlVars = extractOrderedTemplateVariables(rawUrl);
        const rawSample = String(btn.url_sample || '').trim();
        let resolvedExample = '';
        if (rawSample) {
          resolvedExample = /^https?:\/\//i.test(rawSample)
            ? rawSample
            : rawUrl.replace(/{{(\d+)}}/g, rawSample);
        } else if (Array.isArray(btn.example) && btn.example[0]) {
          resolvedExample = String(btn.example[0]).trim();
        } else if (typeof btn.example === 'string' && btn.example.trim()) {
          resolvedExample = btn.example.trim();
        }

        return {
          type: 'URL',
          text: String(btn.text || '').trim(),
          url: rawUrl,
          ...(urlVars.length > 0 && resolvedExample ? { example: [resolvedExample] } : {}),
        };
      }
      if (btnType === 'PHONE_NUMBER') {
        return {
          type: 'PHONE_NUMBER',
          text: String(btn.text || '').trim(),
          phone_number: String(btn.phone_number || '').trim(),
        };
      }
      if (btnType === 'COPY_CODE') {
        return {
          type: 'COPY_CODE',
          example: String(btn.code || btn.example || '').trim(),
        };
      }
      return {
        type: 'QUICK_REPLY',
        text: String(btn.text || '').trim(),
      };
    });

    components.push({
      type: 'BUTTONS',
      buttons: metaButtons,
    });
  }

  return { success: true, components, resolvedHeader };
}

export async function submitMetaMessageTemplate({
  tenantId,
  name,
  category,
  language,
  header,
  body,
  footer,
  buttons,
  sampleValues,
  fallbackMetaId,
}: {
  tenantId: number;
  name: string;
  category: string;
  language?: string;
  header: WhatsAppTemplateHeader | null | undefined;
  body: string;
  footer?: string | null;
  buttons?: WhatsAppTemplateButton[] | null;
  sampleValues?: Record<string, string> | null;
  fallbackMetaId?: string;
}): Promise<{
  ok: boolean;
  statusCode?: number;
  metaTemplateId?: string;
  note?: string;
  resolvedHeader?: WhatsAppTemplateHeader | null;
  errorMessage?: string;
  metaError?: unknown;
  validationErrors?: Record<string, string[]>;
}> {
  const account = await getConnectedWhatsAppAccount(tenantId);

  if (!account || !account.whatsapp_business_account_id || !account.access_token) {
    return {
      ok: true,
      metaTemplateId: fallbackMetaId || '',
      note: 'No active Meta WhatsApp Cloud API account connected; queued locally.',
      resolvedHeader: header,
    };
  }

  const built = await buildMetaTemplateComponents({
    accessToken: account.access_token,
    header,
    body,
    footer,
    buttons,
    sampleValues,
  });

  if (!built.success || !built.components) {
    return {
      ok: false,
      statusCode: 422,
      errorMessage: built.error || 'Template validation failed for Meta submission.',
      validationErrors: built.validationErrors,
    };
  }

  try {
    const cleanName = name.toLowerCase().replace(/[^a-z0-9_]/g, '_');
    const metaRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(account.whatsapp_business_account_id)}/message_templates`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${account.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: cleanName,
          category: (category || 'UTILITY').toUpperCase(),
          language: language || 'en_US',
          components: built.components,
        }),
      }
    );

    const metaData = await metaRes.json();
    if (metaRes.ok && metaData.id) {
      const realId = String(metaData.id);
      return {
        ok: true,
        metaTemplateId: realId,
        note: `Dispatched directly to Meta Cloud API queue (Meta Template ID: ${realId}).`,
        resolvedHeader: built.resolvedHeader,
      };
    }

    if (metaData.error) {
      const detail = metaData.error.error_user_msg || metaData.error.message || 'Meta rejected the template format.';
      return {
        ok: false,
        statusCode: 422,
        errorMessage: detail,
        metaError: metaData.error,
      };
    }

    return {
      ok: false,
      statusCode: 422,
      errorMessage: 'Unexpected response from Meta Graph API when creating template.',
      metaError: metaData,
    };
  } catch (metaErr: unknown) {
    console.warn('Meta template submit network error:', metaErr);
    return {
      ok: false,
      statusCode: 502,
      errorMessage: metaErr instanceof Error ? metaErr.message : 'Failed to contact Meta Graph API.',
    };
  }
}

/**
 * Upload a local file from /public to Meta WhatsApp Media API and return its persistent media_id
 */
export async function uploadMediaToMeta({
  tenantId,
  localFilePath,
  mimeType,
  fileName,
}: {
  tenantId: number;
  localFilePath: string;
  mimeType?: string;
  fileName?: string;
}): Promise<{ success: boolean; mediaId?: string; error?: string }> {
  try {
    const account = await getConnectedWhatsAppAccount(tenantId);

    if (!account?.phone_number_id || !account?.access_token) {
      return { success: false, error: 'No active WhatsApp Cloud API account connected.' };
    }

    const { buffer: fileBuffer, fileName: resolvedName, mimeType: resolvedMime } =
      await readPublicMediaBuffer({ localFilePath, mimeType, fileName });

    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', resolvedMime);
    form.append('file', new Blob([new Uint8Array(fileBuffer)], { type: resolvedMime }), resolvedName);

    const metaRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(account.phone_number_id)}/media`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${account.access_token}`,
        },
        body: form,
      }
    );

    const metaData = await metaRes.json();
    if (!metaRes.ok || metaData.error || !metaData.id) {
      return {
        success: false,
        error: metaData.error?.message || 'Failed to upload media to Meta WhatsApp API.',
      };
    }

    return { success: true, mediaId: metaData.id };
  } catch (err: any) {
    return { success: false, error: err.message || 'Media upload error.' };
  }
}

export interface TemplateMediaHeaderInput {
  type?: 'IMAGE' | 'DOCUMENT' | 'VIDEO';
  source?: 'upload' | 'url' | 'sample';
  file_path?: string;
  url?: string;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
}

export async function resolveTemplateMediaHeaderParam({
  tenantId,
  headerType,
  mediaHeader,
  exampleHandle,
  fallbackBaseUrl,
}: {
  tenantId: number;
  headerType: string;
  mediaHeader?: TemplateMediaHeaderInput | null;
  exampleHandle?: string | null;
  fallbackBaseUrl?: string | null;
}): Promise<{
  headerParam: any | null;
  attachmentMeta: {
    attachment_url: string;
    file_name: string;
    file_size?: number;
    mime_type?: string;
    is_local_file: boolean;
  } | null;
}> {
  const headerTypeUpper = String(headerType || '').toUpperCase();
  if (!['IMAGE', 'DOCUMENT', 'VIDEO'].includes(headerTypeUpper)) {
    return { headerParam: null, attachmentMeta: null };
  }

  const paramType = headerTypeUpper.toLowerCase();
  const defaultSampleByType: Record<string, { path: string; name: string; mime: string }> = {
    IMAGE: { path: '/samples/sample_showcase.jpg', name: 'sample_showcase.jpg', mime: 'image/jpeg' },
    DOCUMENT: { path: '/samples/sample_invoice.pdf', name: 'sample_invoice.pdf', mime: 'application/pdf' },
    VIDEO: { path: '/samples/sample_walkthrough.mp4', name: 'sample_walkthrough.mp4', mime: 'video/mp4' },
  };

  let localFilePath: string | null = mediaHeader?.file_path || null;
  let externalUrl: string | null = mediaHeader?.url || null;
  let fileName: string = mediaHeader?.file_name || defaultSampleByType[headerTypeUpper]?.name || 'attachment';
  let mimeType: string | undefined = mediaHeader?.mime_type || defaultSampleByType[headerTypeUpper]?.mime;
  const fileSize: number | undefined = mediaHeader?.file_size;

  if (!localFilePath && !externalUrl) {
    if (exampleHandle && !String(exampleHandle).includes('scontent.whatsapp.net')) {
      externalUrl = exampleHandle;
    } else {
      const sample = defaultSampleByType[headerTypeUpper];
      if (sample) {
        localFilePath = sample.path;
        fileName = sample.name;
        mimeType = sample.mime;
      }
    }
  }

  if (localFilePath) {
    const metaUpload = await uploadMediaToMeta({
      tenantId,
      localFilePath,
      mimeType,
      fileName,
    });

    const mediaObj: Record<string, any> =
      metaUpload.success && metaUpload.mediaId
        ? { id: metaUpload.mediaId }
        : { link: await resolvePublicMediaUrl(localFilePath, fallbackBaseUrl || undefined) };

    if (paramType === 'document' && fileName) {
      mediaObj.filename = fileName;
    }

    return {
      headerParam: {
        type: paramType,
        [paramType]: mediaObj,
      },
      attachmentMeta: {
        attachment_url: localFilePath,
        file_name: fileName,
        file_size: fileSize,
        mime_type: mimeType,
        is_local_file: true,
      },
    };
  }

  if (externalUrl) {
    const mediaObj: Record<string, any> = { link: externalUrl };
    if (paramType === 'document' && fileName) {
      mediaObj.filename = fileName;
    }
    return {
      headerParam: {
        type: paramType,
        [paramType]: mediaObj,
      },
      attachmentMeta: {
        attachment_url: externalUrl,
        file_name: fileName,
        file_size: fileSize,
        mime_type: mimeType,
        is_local_file: false,
      },
    };
  }

  return { headerParam: null, attachmentMeta: null };
}

/**
 * Dispatch an outbound message via Meta WhatsApp Cloud API
 */
export async function sendMetaWhatsAppMessage({
  tenantId,
  toPhone,
  messageType,
  text,
  templateName,
  templateLanguage = 'en_US',
  components,
  mediaUrl,
  mediaId,
  fileName,
  skipTemplateFallback = false,
}: {
  tenantId: number;
  toPhone: string;
  messageType: 'text' | 'template' | 'image' | 'document' | 'audio' | 'video';
  text?: string;
  templateName?: string;
  templateLanguage?: string;
  components?: any[];
  mediaUrl?: string;
  mediaId?: string;
  fileName?: string;
  skipTemplateFallback?: boolean;
}): Promise<{
  success: boolean;
  metaMessageId?: string;
  error?: string;
  errorCode?: number | null;
  errorSubcode?: number | null;
  errorInfo?: ResolvedWhatsAppError;
}> {
  try {
    const account = await getConnectedWhatsAppAccount(tenantId);

    if (!account || !account.phone_number_id || !account.access_token) {
      return { success: false, error: 'No active WhatsApp Cloud API account connected in workspace settings.' };
    }

    // Clean recipient phone number (Meta expects E.164 digits without plus or spaces)
    let cleanPhone = toPhone.replace(/[^0-9]/g, '');
    if (cleanPhone.length === 10 && !cleanPhone.startsWith('91')) {
      cleanPhone = `91${cleanPhone}`;
    }

    let payload: any = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: cleanPhone,
    };

    const mediaRef = mediaId ? { id: mediaId } : mediaUrl ? { link: mediaUrl } : null;

    if (messageType === 'template') {
      let tName = templateName;
      let tLang = templateLanguage || 'en_US';

      if (!skipTemplateFallback && (!tName || tName === 'hello_world')) {
        // Prefer first approved custom business template
        const fallbackTpl = await queryOne<any>(
          "SELECT name, language FROM templates WHERE tenant_id = ? AND status = 'approved' AND name != 'hello_world' ORDER BY id ASC LIMIT 1",
          [tenantId]
        );
        if (fallbackTpl) {
          tName = fallbackTpl.name;
          tLang = fallbackTpl.language || tLang;
        } else {
          tName = tName || 'hello_world';
        }
      }

      payload.type = 'template';
      payload.template = {
        name: tName,
        language: {
          code: tLang,
        },
        ...(components && components.length > 0 ? { components } : {}),
      };
    } else if (messageType === 'image' && mediaRef) {
      payload.type = 'image';
      payload.image = {
        ...mediaRef,
        ...(text ? { caption: text } : {}),
      };
    } else if (messageType === 'video' && mediaRef) {
      payload.type = 'video';
      payload.video = {
        ...mediaRef,
        ...(text ? { caption: text } : {}),
      };
    } else if (messageType === 'audio' && mediaRef) {
      payload.type = 'audio';
      payload.audio = mediaRef;
    } else if (messageType === 'document' && mediaRef) {
      payload.type = 'document';
      payload.document = {
        ...mediaRef,
        ...(text ? { caption: text } : {}),
        ...(fileName ? { filename: fileName } : {}),
      };
    } else {
      payload.type = 'text';
      payload.text = {
        preview_url: false,
        body: text || '',
      };
    }

    const metaRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(account.phone_number_id)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${account.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );

    const metaData = await metaRes.json();

    if (!metaRes.ok || metaData.error) {
      console.error('Meta Send Error:', metaData.error);
      const errorInfo = resolveWhatsAppError(metaData.error);
      return {
        success: false,
        error: errorInfo.formattedMessage,
        errorCode: errorInfo.code,
        errorSubcode: errorInfo.subcode,
        errorInfo,
      };
    }

    const metaMessageId = metaData.messages?.[0]?.id;
    return {
      success: true,
      metaMessageId,
    };
  } catch (err: any) {
    console.error('sendMetaWhatsAppMessage exception:', err);
    return {
      success: false,
      error: err.message || 'Network error while contacting Meta WhatsApp API.',
    };
  }
}

/**
 * Dispatch or retract an emoji reaction on WhatsApp via Meta Cloud API
 */
export async function sendMetaReaction({
  tenantId,
  toPhone,
  metaMessageId,
  emoji,
}: {
  tenantId: number;
  toPhone: string;
  metaMessageId: string;
  emoji: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const account = await getConnectedWhatsAppAccount(tenantId);

    if (!account?.phone_number_id || !account?.access_token) {
      return { success: false, error: 'No active WhatsApp account connected.' };
    }

    let cleanPhone = toPhone.replace(/[^0-9]/g, '');
    if (cleanPhone.length === 10 && !cleanPhone.startsWith('91')) {
      cleanPhone = `91${cleanPhone}`;
    }

    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: cleanPhone,
      type: 'reaction',
      reaction: {
        message_id: metaMessageId,
        emoji: emoji || '', // empty string removes the reaction in WhatsApp
      },
    };

    const metaRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(account.phone_number_id)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${account.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );

    const metaData = await metaRes.json();
    if (!metaRes.ok || metaData.error) {
      console.warn('Meta reaction dispatch error:', metaData.error);
      return { success: false, error: metaData.error?.message || 'Meta rejected reaction' };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function processWebhookEvent(payload: any): Promise<void> {
  const entries = payload?.entry || [];

  for (const entry of entries) {
    const changes = entry?.changes || [];

    for (const change of changes) {
      const field = change?.field;
      const value = change?.value || {};

      // 1. Handle WABA-level events: message_template_status_update
      if (field === 'message_template_status_update') {
        const wabaId = entry?.id;
        const event = String(value?.event || '').toUpperCase(); // APPROVED, REJECTED, PAUSED
        const templateId = String(value?.message_template_id || '');
        const templateName = value?.message_template_name;
        const templateLanguage = value?.message_template_language || 'en_US';

        const account = await queryOne<any>(
          'SELECT tenant_id FROM whatsapp_accounts WHERE whatsapp_business_account_id = ? LIMIT 1',
          [wabaId]
        );

        if (account) {
          const tenantId = account.tenant_id;
          let newStatus: 'approved' | 'rejected' | 'submitted' = 'submitted';
          if (event === 'APPROVED' || event === 'PAUSED') {
            newStatus = 'approved';
          } else if (event === 'REJECTED') {
            newStatus = 'rejected';
          }

          const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

          await execute(
            `UPDATE templates 
             SET status = ?, meta_template_id = ?, updated_at = ?
             WHERE tenant_id = ? AND (meta_template_id = ? OR (name = ? AND language = ?))`,
            [newStatus, templateId, nowStr, tenantId, templateId, templateName, templateLanguage]
          );
        }
        continue;
      }

      // 2. Handle phone-number level events (messages, message statuses)
      const metadata = value?.metadata || {};
      const phoneNumberId = metadata?.phone_number_id;

      if (!phoneNumberId) continue;

      const account = await queryOne<any>(
        'SELECT tenant_id FROM whatsapp_accounts WHERE phone_number_id = ? LIMIT 1',
        [phoneNumberId]
      );

      if (!account) {
        console.warn(`WhatsApp Webhook: No account found for phone_number_id ${phoneNumberId}`);
        continue;
      }

      const tenantId = account.tenant_id;

      // Handle incoming messages
      if (value.messages && Array.isArray(value.messages)) {
        await handleIncomingMessages(value, tenantId);
      }

      // Handle message statuses (sent, delivered, read, failed)
      if (value.statuses && Array.isArray(value.statuses)) {
        await handleStatusUpdates(value.statuses, tenantId);
      }
    }
  }
}

async function handleIncomingMessages(value: any, tenantId: number): Promise<void> {
  const contactsData = value.contacts || [];
  const profileName = contactsData[0]?.profile?.name || 'WhatsApp User';
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString().slice(0, 19).replace('T', ' ');
  const windowExpiry = new Date(nowMs + 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 19)
    .replace('T', ' ');

  for (const msg of value.messages) {
    const metaMessageId = msg.id;
    const fromNumber = msg.from;
    const type = msg.type || 'text';

    if (!fromNumber || !metaMessageId) continue;

    // Handle inbound message revocation ("Delete for everyone" from customer)
    const revokeOriginalId =
      (type === 'revoke' && msg.revoke?.original_message_id) ||
      (type === 'unsupported' &&
        msg.unsupported?.type === 'revoke' &&
        (msg.unsupported?.original_message_id || msg.context?.id)) ||
      null;

    if (revokeOriginalId) {
      const targetMsg = await queryOne<any>(
        'SELECT id, metadata FROM messages WHERE tenant_id = ? AND meta_message_id = ? LIMIT 1',
        [tenantId, revokeOriginalId]
      );
      if (targetMsg) {
        const meta: any = parseJson(targetMsg.metadata, {});
        meta.is_deleted = true;
        meta.deleted_scope = 'everyone';
        meta.deleted_by = profileName;
        meta.deleted_by_customer = true;
        meta.deleted_at = now;
        meta.revoke_event_id = metaMessageId;
        delete meta.attachment_url;
        delete meta.file_name;

        await execute(
          'UPDATE messages SET message = ?, metadata = ?, updated_at = ? WHERE id = ?',
          ['🚫 This message was deleted', JSON.stringify(meta), now, targetMsg.id]
        );
      }
      continue;
    }

    // Handle inbound emoji reaction
    if (type === 'reaction' && msg.reaction?.message_id) {
      const targetMetaId = msg.reaction.message_id;
      const emoji = msg.reaction.emoji;
      const targetMsg = await queryOne<any>(
        'SELECT id, metadata FROM messages WHERE tenant_id = ? AND meta_message_id = ? LIMIT 1',
        [tenantId, targetMetaId]
      );
      if (targetMsg) {
        const meta: any = parseJson(targetMsg.metadata, {});
        let reactions: any[] = meta.reactions || [];
        if (!emoji) {
          // Empty emoji means reaction removed
          reactions = reactions.filter((r: any) => r.from !== fromNumber);
        } else {
          const existingIdx = reactions.findIndex((r: any) => r.from === fromNumber);
          if (existingIdx >= 0) {
            reactions[existingIdx] = { emoji, from: fromNumber, name: profileName, at: now };
          } else {
            reactions.push({ emoji, from: fromNumber, name: profileName, at: now });
          }
        }
        meta.reactions = reactions;
        await execute('UPDATE messages SET metadata = ?, updated_at = ? WHERE id = ?', [
          JSON.stringify(meta),
          now,
          targetMsg.id,
        ]);
      }
      continue;
    }

    // Deduplication check
    const existing = await queryOne(
      'SELECT id FROM messages WHERE tenant_id = ? AND meta_message_id = ? LIMIT 1',
      [tenantId, metaMessageId]
    );

    if (existing) continue;

    // Contact upsert with canonical phone formatting
    const formattedFrom = fromNumber.startsWith('+') ? fromNumber : `+${fromNumber}`;
    let contact = await queryOne<any>(
      'SELECT id, name FROM contacts WHERE tenant_id = ? AND (phone = ? OR phone = ?) LIMIT 1',
      [tenantId, formattedFrom, fromNumber]
    );

    if (!contact) {
      try {
        const contactRes = await execute(
          `INSERT INTO contacts (tenant_id, name, phone, status, lead_score, lead_category, source, last_interaction_at, created_at, updated_at)
           VALUES (?, ?, ?, 'lead', 20, 'warm', 'WhatsApp Inbound', ?, ?, ?)`,
          [tenantId, profileName, formattedFrom, now, now, now]
        );
        contact = { id: contactRes.insertId, name: profileName };
      } catch (insertErr: any) {
        // In case of concurrent inbound message race condition
        contact = await queryOne<any>(
          'SELECT id, name FROM contacts WHERE tenant_id = ? AND (phone = ? OR phone = ?) LIMIT 1',
          [tenantId, formattedFrom, fromNumber]
        );
      }
    } else {
      await execute('UPDATE contacts SET last_interaction_at = ? WHERE id = ?', [now, contact.id]);
    }

    // Conversation upsert
    let conversation = await queryOne<any>(
      'SELECT id, unread_count, assigned_user_id FROM conversations WHERE tenant_id = ? AND contact_id = ? LIMIT 1',
      [tenantId, contact.id]
    );

    if (!conversation) {
      const convRes = await execute(
        `INSERT INTO conversations (tenant_id, contact_id, status, last_message_at, window_expires_at, unread_count, created_at, updated_at)
         VALUES (?, ?, 'open', ?, ?, 1, ?, ?)`,
        [tenantId, contact.id, now, windowExpiry, now, now]
      );
      conversation = { id: convRes.insertId, unread_count: 1, assigned_user_id: null };
    } else {
      await execute(
        `UPDATE conversations 
         SET status = 'open', last_message_at = ?, window_expires_at = ?, unread_count = unread_count + 1, updated_at = ?
         WHERE id = ?`,
        [now, windowExpiry, now, conversation.id]
      );
    }

    // Extract text body
    let textBody = '';
    if (type === 'text') {
      textBody = msg.text?.body || '';
    } else if (type === 'button') {
      textBody = msg.button?.text || msg.button?.payload || '[Button Reply]';
    } else if (type === 'interactive') {
      textBody =
        msg.interactive?.button_reply?.title ||
        msg.interactive?.list_reply?.title ||
        '[Interactive Reply]';
    } else if (type === 'image') {
      textBody = msg.image?.caption || '[Image]';
    } else if (type === 'document') {
      textBody = msg.document?.filename || '[Document]';
    } else if (type === 'unsupported' && msg.unsupported?.type === 'revoke') {
      textBody = '🚫 Customer deleted a message on WhatsApp';
    } else {
      textBody = `[${type.charAt(0).toUpperCase() + type.slice(1)} message]`;
    }

    // Automatic WhatsApp Opt-Out / Opt-In keyword detection
    const normalizedKeyword = textBody.trim().toUpperCase().replace(/[.!?]+$/, '');
    const OPT_OUT_KEYWORDS = new Set([
      'STOP',
      'STOP ALL',
      'STOP PROMOTIONS',
      'UNSUBSCRIBE',
      'OPT OUT',
      'OPTOUT',
      'CANCEL',
      'QUIT',
      'END',
    ]);
    const OPT_IN_KEYWORDS = new Set([
      'START',
      'SUBSCRIBE',
      'OPT IN',
      'OPTIN',
      'UNSTOP',
      'RESUME',
    ]);

    if (OPT_OUT_KEYWORDS.has(normalizedKeyword)) {
      await execute(
        `UPDATE contacts
         SET opt_in_status = 'opted_out',
             opt_in_source = 'WhatsApp Keyword',
             opt_in_updated_at = ?,
             opt_out_reason = ?,
             updated_at = ?
         WHERE id = ? AND tenant_id = ?`,
        [now, `Customer replied: ${textBody.trim().slice(0, 100)}`, now, contact.id, tenantId]
      );
    } else if (OPT_IN_KEYWORDS.has(normalizedKeyword)) {
      await execute(
        `UPDATE contacts
         SET opt_in_status = 'opted_in',
             opt_in_source = 'WhatsApp Keyword',
             opt_in_updated_at = ?,
             opt_out_reason = NULL,
             updated_at = ?
         WHERE id = ? AND tenant_id = ?`,
        [now, now, contact.id, tenantId]
      );
    }

    // Insert message
    const msgInsert = await execute(
      `INSERT INTO messages (tenant_id, conversation_id, sender_id, direction, message_type, message, status, meta_message_id, is_internal_note, metadata, created_at, updated_at)
       VALUES (?, ?, NULL, 'inbound', ?, ?, 'delivered', ?, 0, ?, ?, ?)`,
      [
        tenantId,
        conversation.id,
        type === 'text' || type === 'button' || type === 'interactive' || type === 'unsupported'
          ? 'text'
          : 'document',
        textBody,
        metaMessageId,
        JSON.stringify(msg),
        now,
        now,
      ]
    );

    // Fire Web Push alerts for authorized tenant users before returning webhook ACK
    try {
      await notifyInboundWhatsAppPush({
        tenantId,
        conversationId: Number(conversation.id),
        assignedUserId: conversation.assigned_user_id ? Number(conversation.assigned_user_id) : null,
        contactName: contact?.name || profileName || 'Customer',
        messagePreview: textBody || 'New message received',
        messageId: Number(msgInsert.insertId) || null,
      });
    } catch (pushErr) {
      console.warn('Web Push dispatch warning:', pushErr);
    }
  }
}

const MESSAGE_STATUS_RANK: Record<string, number> = {
  failed: 0,
  pending: 0,
  sent: 1,
  delivered: 2,
  read: 3,
};

async function handleStatusUpdates(statuses: any[], tenantId: number): Promise<void> {
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  for (const statusObj of statuses) {
    const metaMessageId = statusObj.id;
    const newStatus = statusObj.status; // sent, delivered, read, failed
    const errorObj = statusObj.errors?.[0] || null;

    if (!metaMessageId || !newStatus) continue;

    // 1. Update messages table monotonically so out-of-order Meta webhooks never downgrade read -> delivered -> sent
    const msg = await queryOne<any>(
      'SELECT id, status, metadata FROM messages WHERE tenant_id = ? AND meta_message_id = ? LIMIT 1',
      [tenantId, metaMessageId]
    );
    const prevMsgStatus = msg ? String(msg.status || '') : null;

    if (msg) {
      const meta: any = parseJson(msg.metadata, {});
      const currentStatus = String(msg.status || 'pending');
      const currentRank = MESSAGE_STATUS_RANK[currentStatus] ?? 0;
      const incomingRank = MESSAGE_STATUS_RANK[newStatus] ?? -1;

      const nowIso = formatIsoInTimeZone(new Date(), APP_TIMEZONE) || now;
      if (newStatus === 'failed') {
        meta.error = buildStoredMessageError(
          errorObj || {
            title: 'Delivery Failure',
            message: 'Message could not be delivered by Meta',
          }
        );
        meta.failed_at = meta.failed_at || nowIso;
      } else if (newStatus === 'sent') {
        meta.sent_at = meta.sent_at || nowIso;
      } else if (newStatus === 'delivered') {
        meta.delivered_at = meta.delivered_at || nowIso;
      } else if (newStatus === 'read') {
        meta.delivered_at = meta.delivered_at || nowIso;
        meta.read_at = meta.read_at || nowIso;
      }

      const shouldUpdateStatus =
        newStatus === 'failed'
          ? currentRank < 2
          : incomingRank > currentRank;
      const nextStatus = shouldUpdateStatus ? newStatus : currentStatus;

      await execute(
        'UPDATE messages SET status = ?, metadata = ?, updated_at = ? WHERE id = ?',
        [nextStatus, JSON.stringify(meta), now, msg.id]
      );
    } else {
      await execute(
        `UPDATE messages
         SET status = CASE
           WHEN ? = 'read' THEN 'read'
           WHEN ? = 'delivered' AND status != 'read' THEN 'delivered'
           WHEN ? = 'sent' AND status NOT IN ('delivered', 'read') THEN 'sent'
           WHEN ? = 'failed' AND status NOT IN ('delivered', 'read') THEN 'failed'
           ELSE status
         END,
         updated_at = ?
         WHERE tenant_id = ? AND meta_message_id = ?`,
        [newStatus, newStatus, newStatus, newStatus, now, tenantId, metaMessageId]
      );
    }

    // 2. Update campaign_recipients table if part of a campaign (without downgrading read/delivered)
    const errorStr = errorObj
      ? formatWhatsAppErrorLine(errorObj)
      : newStatus === 'failed'
        ? 'Delivery failed by Meta WhatsApp Cloud API'
        : null;
    await execute(
      `UPDATE campaign_recipients 
       SET status = CASE
             WHEN ? = 'read' THEN 'read'
             WHEN ? = 'delivered' AND status != 'read' THEN 'delivered'
             WHEN ? = 'sent' AND status NOT IN ('delivered', 'read') THEN 'sent'
             WHEN ? = 'failed' AND status NOT IN ('delivered', 'read') THEN 'failed'
             ELSE status
           END,
           delivered_at = CASE WHEN (? = 'delivered' OR ? = 'read') THEN COALESCE(delivered_at, ?) ELSE delivered_at END,
           read_at = CASE WHEN ? = 'read' THEN COALESCE(read_at, ?) ELSE read_at END,
           error_message = COALESCE(?, error_message),
           updated_at = ?
       WHERE tenant_id = ? AND meta_message_id = ?`,
      [
        newStatus,
        newStatus,
        newStatus,
        newStatus,
        newStatus,
        newStatus,
        now,
        newStatus,
        now,
        errorStr,
        now,
        tenantId,
        metaMessageId,
      ]
    );

    // 3. Recalculate parent campaign delivery/read/failed metrics if matched
    const recipient = await queryOne<any>(
      'SELECT campaign_id FROM campaign_recipients WHERE tenant_id = ? AND meta_message_id = ? LIMIT 1',
      [tenantId, metaMessageId]
    );

    if (recipient?.campaign_id) {
      await execute(
        `UPDATE campaigns c
         SET sent_count = (SELECT COUNT(*) FROM campaign_recipients WHERE campaign_id = c.id AND status IN ('sent', 'delivered', 'read')),
             delivered_count = (SELECT COUNT(*) FROM campaign_recipients WHERE campaign_id = c.id AND (status = 'delivered' OR status = 'read')),
             read_count = (SELECT COUNT(*) FROM campaign_recipients WHERE campaign_id = c.id AND status = 'read'),
             failed_count = (SELECT COUNT(*) FROM campaign_recipients WHERE campaign_id = c.id AND status = 'failed'),
             updated_at = ?
         WHERE id = ?`,
        [now, recipient.campaign_id]
      );
    }

    if (
      newStatus === 'failed' &&
      prevMsgStatus !== 'failed' &&
      prevMsgStatus !== 'delivered' &&
      prevMsgStatus !== 'read'
    ) {
      try {
        await notifyWhatsAppStatusPushIfFailed({
          tenantId,
          metaMessageId,
          errorCode: errorObj?.code ?? null,
          errorTitle: errorObj?.title ?? null,
          errorMessage: errorObj?.error_data?.details || errorObj?.message || null,
        });
      } catch (pushErr) {
        console.warn('Failure status Web Push warning:', pushErr);
      }
    }
  }
}
