import crypto from 'crypto';
import { execute, query } from './db';
import { decryptSecret } from './crypto';
import {
  getRequestBaseUrl,
  parseMetaAppSecretList,
  verifyMetaWebhookSignature,
} from './whatsapp';

const GRAPH_BASE_URL = 'https://graph.facebook.com/v21.0';
const SIP_CALLING_ERROR_CODES = new Set([138024, 138025]);

export interface WhatsAppAccountRow {
  id: number;
  tenant_id: number;
  phone_number_id: string;
  whatsapp_business_account_id: string | null;
  display_phone_number: string | null;
  encrypted_access_token: string | null;
  encrypted_app_secret?: string | null;
  webhook_verify_token: string | null;
  status: string;
  connected_at: string | Date | null;
  created_at?: string | Date | null;
  updated_at?: string | Date | null;
}

export interface AppSecretStatus {
  env_configured: boolean;
  env_count: number;
  env_masked: string | null;
  account_configured: boolean;
  account_masked: string | null;
  ready: boolean;
}

export interface RuntimeWebhookConfig {
  callback_url: string;
  configured_app_url: string | null;
  configured_callback_url: string | null;
  active_tunnel_url: string | null;
  tunnel_callback_url: string | null;
  request_origin: string | null;
  local_callback_url: string | null;
  tunnel_mismatch: boolean;
  is_https: boolean;
  verify_token_configured: boolean;
  app_secret_status: AppSecretStatus;
}

export interface MetaPreflightResult {
  success: boolean;
  message: string;
  error?: unknown;
  using_saved_token?: boolean;
  data?: {
    id: string;
    verified_name: string | null;
    display_phone_number: string | null;
    code_verification_status: string | null;
    quality_rating: string | null;
    platform_type: string | null;
    name_status: string | null;
    status: string | null;
    messaging_limit_tier: string | null;
    webhook_configuration: { application?: string } | null;
    meta_app: { id: string; name: string | null; link?: string | null } | null;
    waba: {
      id: string;
      name: string | null;
      account_review_status: string | null;
      business_verification_status: string | null;
      ownership_type: string | null;
      currency: string | null;
      message_template_namespace: string | null;
      phone_belongs_to_waba: boolean | null;
      phone_numbers_count: number | null;
    } | null;
    subscriptions: {
      checked: boolean;
      error: string | null;
      current_app_subscribed: boolean | null;
      apps: Array<{
        id: string;
        name: string | null;
        category: string | null;
        link: string | null;
        override_callback_uri: string | null;
      }>;
    };
    eligibility: {
      can_send_message: string | null;
      blockers: Array<{
        entity_type: string;
        code?: number;
        description: string;
        solution?: string;
      }>;
      warnings: string[];
    };
  };
}

export function getEnvMetaAppSecrets(): string[] {
  const seen = new Set<string>();
  for (const raw of [
    process.env.META_APP_SECRET,
    process.env.WHATSAPP_APP_SECRET,
    process.env.META_APP_SECRETS,
  ]) {
    for (const part of parseMetaAppSecretList(raw)) {
      seen.add(part);
    }
  }
  return Array.from(seen);
}

export function maskAppSecret(plaintext: string | null | undefined): string | null {
  const clean = (plaintext || '').trim();
  if (!clean) return null;
  if (clean.length <= 10) return '••••••••';
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

export function safeDecryptSecret(stored: string | null | undefined): string {
  if (!stored) return '';
  try {
    return decryptSecret(stored);
  } catch (err) {
    console.warn('Could not decrypt stored WhatsApp secret:', err);
    return '';
  }
}

export async function hasWhatsappAppSecretColumn(): Promise<boolean> {
  const g = globalThis as { __ineraktWaAppSecretColReady?: boolean };
  if (g.__ineraktWaAppSecretColReady) return true;
  try {
    const cols = await query<Record<string, unknown>>(
      "SHOW COLUMNS FROM whatsapp_accounts LIKE 'encrypted_app_secret'"
    );
    if (cols.length > 0) {
      g.__ineraktWaAppSecretColReady = true;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function ensureWhatsappAppSecretColumn(): Promise<boolean> {
  if (await hasWhatsappAppSecretColumn()) return true;
  const g = globalThis as { __ineraktWaAppSecretColReady?: boolean };
  try {
    await execute(
      'ALTER TABLE whatsapp_accounts ADD COLUMN encrypted_app_secret TEXT NULL AFTER encrypted_access_token'
    );
    g.__ineraktWaAppSecretColReady = true;
    return true;
  } catch (err) {
    console.warn('Could not add whatsapp_accounts.encrypted_app_secret column:', err);
    return hasWhatsappAppSecretColumn();
  }
}

function extractWebhookAccountIdentifiers(rawBody: string): {
  phoneNumberIds: Set<string>;
  wabaIds: Set<string>;
} {
  const phoneNumberIds = new Set<string>();
  const wabaIds = new Set<string>();
  try {
    const parsed = JSON.parse(rawBody);
    const entries = Array.isArray(parsed?.entry) ? parsed.entry : [];
    for (const entry of entries) {
      if (entry?.id) wabaIds.add(String(entry.id));
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const pnId = change?.value?.metadata?.phone_number_id;
        if (pnId) phoneNumberIds.add(String(pnId));
      }
    }
  } catch {
    // Ignore malformed JSON here; caller returns 400 after signature verification
  }
  return { phoneNumberIds, wabaIds };
}

export async function getAllAccountAppSecrets(rawBody?: string): Promise<string[]> {
  if (!(await hasWhatsappAppSecretColumn())) return [];

  const rows = await query<{
    phone_number_id: string | null;
    whatsapp_business_account_id: string | null;
    encrypted_app_secret: string | null;
  }>(
    `SELECT phone_number_id, whatsapp_business_account_id, encrypted_app_secret
     FROM whatsapp_accounts
     WHERE encrypted_app_secret IS NOT NULL AND encrypted_app_secret != ''
     ORDER BY (status = 'connected') DESC, updated_at DESC
     LIMIT 50`
  );

  if (rows.length === 0) return [];

  const { phoneNumberIds, wabaIds } = rawBody
    ? extractWebhookAccountIdentifiers(rawBody)
    : { phoneNumberIds: new Set<string>(), wabaIds: new Set<string>() };

  const matchedSecrets: string[] = [];
  const otherSecrets: string[] = [];

  for (const row of rows) {
    const plain = safeDecryptSecret(row.encrypted_app_secret);
    if (!plain) continue;
    const isMatch =
      (row.phone_number_id && phoneNumberIds.has(String(row.phone_number_id))) ||
      (row.whatsapp_business_account_id && wabaIds.has(String(row.whatsapp_business_account_id)));
    if (isMatch) {
      matchedSecrets.push(plain);
    } else {
      otherSecrets.push(plain);
    }
  }

  return Array.from(new Set([...matchedSecrets, ...otherSecrets]));
}

/**
 * Verify incoming Meta webhook signature against env secrets (including comma-separated secrets)
 * and any per-account encrypted Meta App Secrets stored in `whatsapp_accounts`.
 */
export async function verifyMetaWebhookRequestSignature(
  rawBody: string,
  signatureHeader: string | null
): Promise<{ valid: boolean; status: number; reason?: string }> {
  // Fast path: if signature header is present and an env secret validates it, skip DB query
  if (signatureHeader) {
    const fastEnvCheck = verifyMetaWebhookSignature(rawBody, signatureHeader);
    if (fastEnvCheck.valid) {
      return fastEnvCheck;
    }
  }

  const dbSecrets = await getAllAccountAppSecrets(rawBody);
  return verifyMetaWebhookSignature(rawBody, signatureHeader, dbSecrets);
}

async function detectActiveNgrokHttpsUrl(shouldProbe: boolean): Promise<string | null> {
  if (!shouldProbe) return null;
  try {
    const res = await fetch('http://127.0.0.1:4040/api/tunnels', {
      method: 'GET',
      signal: AbortSignal.timeout(600),
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as {
      tunnels?: Array<{ public_url?: string; config?: { addr?: string } }>;
    } | null;
    const tunnels = Array.isArray(data?.tunnels) ? data.tunnels : [];
    const httpsTunnels = tunnels.filter(
      (t): t is { public_url: string; config?: { addr?: string } } =>
        typeof t?.public_url === 'string' && t.public_url.startsWith('https://')
    );
    if (httpsTunnels.length === 0) return null;

    const port = (process.env.PORT || '3000').trim();
    const preferred =
      httpsTunnels.find((t) => String(t?.config?.addr || '').includes(`:${port}`)) ||
      httpsTunnels[0];
    return String(preferred.public_url).trim().replace(/\/$/, '');
  } catch {
    return null;
  }
}

export async function detectRuntimeWebhookEnvironment(
  request: Request,
  account?: {
    webhook_verify_token?: string | null;
    encrypted_app_secret?: string | null;
  } | null
): Promise<RuntimeWebhookConfig> {
  const configuredAppUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || '')
    .trim()
    .replace(/\/$/, '');
  const requestOrigin = getRequestBaseUrl(request) || null;
  const shouldProbeNgrok =
    Boolean(requestOrigin && /localhost|127\.0\.0\.1|ngrok/i.test(requestOrigin)) ||
    configuredAppUrl.toLowerCase().includes('ngrok');

  const activeTunnelUrl = await detectActiveNgrokHttpsUrl(shouldProbeNgrok);

  const recommendedBase =
    (activeTunnelUrl && activeTunnelUrl.startsWith('https://') ? activeTunnelUrl : '') ||
    (configuredAppUrl.startsWith('https://') ? configuredAppUrl : '') ||
    (requestOrigin && requestOrigin.startsWith('https://') ? requestOrigin : '') ||
    configuredAppUrl ||
    requestOrigin ||
    '';

  const callbackUrl = recommendedBase
    ? `${recommendedBase}/api/webhooks/whatsapp`
    : '/api/webhooks/whatsapp';

  const envSecrets = getEnvMetaAppSecrets();
  const accountAppSecret = safeDecryptSecret(account?.encrypted_app_secret);
  const effectiveVerifyToken =
    (account?.webhook_verify_token || '').trim() ||
    (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim();

  return {
    callback_url: callbackUrl,
    configured_app_url: configuredAppUrl || null,
    configured_callback_url: configuredAppUrl
      ? `${configuredAppUrl}/api/webhooks/whatsapp`
      : null,
    active_tunnel_url: activeTunnelUrl,
    tunnel_callback_url: activeTunnelUrl
      ? `${activeTunnelUrl}/api/webhooks/whatsapp`
      : null,
    request_origin: requestOrigin,
    local_callback_url: requestOrigin ? `${requestOrigin}/api/webhooks/whatsapp` : null,
    tunnel_mismatch: Boolean(
      activeTunnelUrl && configuredAppUrl && activeTunnelUrl !== configuredAppUrl
    ),
    is_https: callbackUrl.startsWith('https://'),
    verify_token_configured: Boolean(effectiveVerifyToken),
    app_secret_status: {
      env_configured: envSecrets.length > 0,
      env_count: envSecrets.length,
      env_masked: envSecrets.length > 0 ? maskAppSecret(envSecrets[0]) : null,
      account_configured: Boolean(accountAppSecret),
      account_masked: accountAppSecret ? maskAppSecret(accountAppSecret) : null,
      ready: Boolean(accountAppSecret || envSecrets.length > 0),
    },
  };
}

interface GraphApiError {
  message?: string;
  error_user_msg?: string;
  code?: number;
  type?: string;
}

interface GraphJsonPayload {
  error?: GraphApiError;
  data?: Array<Record<string, unknown>>;
  id?: string;
  name?: string;
  link?: string;
  success?: boolean;
  verified_name?: string;
  display_phone_number?: string;
  code_verification_status?: string;
  quality_rating?: string;
  platform_type?: string;
  name_status?: string;
  status?: string;
  whatsapp_business_manager_messaging_limit?: string;
  messaging_limit_tier?: string;
  webhook_configuration?: { application?: string };
  account_review_status?: string;
  business_verification_status?: string;
  ownership_type?: string;
  currency?: string;
  message_template_namespace?: string;
  health_status?: HealthStatusPayload;
}

interface HealthStatusEntity {
  entity_type?: string;
  can_send_message?: string;
  errors?: Array<{
    error_code?: number;
    error_description?: string;
    possible_solution?: string;
  }>;
}

interface HealthStatusPayload {
  can_send_message?: string;
  entities?: HealthStatusEntity[];
}

async function fetchGraphJson(pathWithQuery: string, accessToken: string): Promise<{
  ok: boolean;
  status: number;
  data: GraphJsonPayload;
}> {
  const res = await fetch(`${GRAPH_BASE_URL}/${pathWithQuery}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    signal: AbortSignal.timeout(8000),
  });
  const data = (await res.json().catch(() => ({}))) as GraphJsonPayload;
  return { ok: res.ok && !data?.error, status: res.status, data };
}

function normalizePhoneDigits(val: string | null | undefined): string {
  return String(val || '').replace(/[^0-9]/g, '');
}

function extractHealthBlockers(healthStatus: HealthStatusPayload | null | undefined): Array<{
  entity_type: string;
  code?: number;
  description: string;
  solution?: string;
}> {
  const blockers: Array<{
    entity_type: string;
    code?: number;
    description: string;
    solution?: string;
  }> = [];
  if (!healthStatus || typeof healthStatus !== 'object') return blockers;

  const entities = Array.isArray(healthStatus.entities) ? healthStatus.entities : [];
  for (const entity of entities) {
    const errors = Array.isArray(entity?.errors) ? entity.errors : [];
    const entityBlocked = entity?.can_send_message && entity.can_send_message !== 'AVAILABLE';
    for (const err of errors) {
      const code = typeof err?.error_code === 'number' ? err.error_code : undefined;
      if (!entityBlocked && code && SIP_CALLING_ERROR_CODES.has(code)) {
        continue;
      }
      if (err?.error_description) {
        blockers.push({
          entity_type: String(entity.entity_type || 'ACCOUNT'),
          code,
          description: String(err.error_description),
          solution: err.possible_solution ? String(err.possible_solution) : undefined,
        });
      }
    }
    if (entityBlocked && errors.length === 0) {
      blockers.push({
        entity_type: String(entity.entity_type || 'ACCOUNT'),
        description: `${entity.entity_type || 'Account'} messaging status is ${entity.can_send_message}.`,
      });
    }
  }
  return blockers;
}

export async function runMetaPreflightValidation({
  phoneNumberId,
  wabaId,
  displayPhoneNumber,
  accessToken,
  usingSavedToken = false,
  expectedCallbackUrl,
}: {
  phoneNumberId: string;
  wabaId?: string | null;
  displayPhoneNumber?: string | null;
  accessToken: string;
  usingSavedToken?: boolean;
  expectedCallbackUrl?: string | null;
}): Promise<MetaPreflightResult> {
  const cleanPhoneId = phoneNumberId.trim();
  const cleanWabaId = (wabaId || '').trim();

  const fullPhoneFields =
    'id,verified_name,display_phone_number,code_verification_status,quality_rating,platform_type,webhook_configuration,name_status,status,whatsapp_business_manager_messaging_limit,messaging_limit_tier,health_status';
  const basePhoneFields =
    'id,verified_name,display_phone_number,code_verification_status,quality_rating,platform_type,webhook_configuration,name_status,status,whatsapp_business_manager_messaging_limit,messaging_limit_tier';

  let phoneRes = await fetchGraphJson(
    `${encodeURIComponent(cleanPhoneId)}?fields=${fullPhoneFields}`,
    accessToken
  );

  if (
    !phoneRes.ok &&
    phoneRes.data?.error?.code === 100 &&
    String(phoneRes.data?.error?.message || '').includes('health_status')
  ) {
    phoneRes = await fetchGraphJson(
      `${encodeURIComponent(cleanPhoneId)}?fields=${basePhoneFields}`,
      accessToken
    );
  }

  if (!phoneRes.ok) {
    return {
      success: false,
      using_saved_token: usingSavedToken,
      message:
        phoneRes.data?.error?.error_user_msg ||
        phoneRes.data?.error?.message ||
        'Meta API returned an error verifying credentials.',
      error: phoneRes.data?.error,
    };
  }

  const phoneData = phoneRes.data;

  const [appSettled, wabaSettled, wabaNumbersSettled, subscribedSettled] =
    await Promise.allSettled([
      fetchGraphJson('app?fields=id,name,link', accessToken),
      cleanWabaId
        ? fetchGraphJson(
            `${encodeURIComponent(
              cleanWabaId
            )}?fields=id,name,currency,account_review_status,business_verification_status,ownership_type,message_template_namespace,health_status`,
            accessToken
          ).then(async (res) => {
            if (
              !res.ok &&
              res.data?.error?.code === 100 &&
              String(res.data?.error?.message || '').includes('health_status')
            ) {
              return fetchGraphJson(
                `${encodeURIComponent(
                  cleanWabaId
                )}?fields=id,name,currency,account_review_status,business_verification_status,ownership_type,message_template_namespace`,
                accessToken
              );
            }
            return res;
          })
        : Promise.resolve(null),
      cleanWabaId
        ? fetchGraphJson(
            `${encodeURIComponent(cleanWabaId)}/phone_numbers?fields=id,display_phone_number,verified_name,status&limit=50`,
            accessToken
          )
        : Promise.resolve(null),
      cleanWabaId
        ? fetchGraphJson(`${encodeURIComponent(cleanWabaId)}/subscribed_apps`, accessToken)
        : Promise.resolve(null),
    ]);

  const appResult = appSettled.status === 'fulfilled' ? appSettled.value : null;
  const metaApp = appResult?.ok && appResult.data?.id
    ? {
        id: String(appResult.data.id),
        name: appResult.data.name ? String(appResult.data.name) : null,
        link: appResult.data.link ? String(appResult.data.link) : null,
      }
    : null;

  const wabaResult = wabaSettled.status === 'fulfilled' ? wabaSettled.value : null;
  const wabaNumbersResult =
    wabaNumbersSettled.status === 'fulfilled' ? wabaNumbersSettled.value : null;
  const subscribedResult =
    subscribedSettled.status === 'fulfilled' ? subscribedSettled.value : null;

  const warnings: string[] = [];
  let phoneBelongsToWaba: boolean | null = null;
  let phoneNumbersCount: number | null = null;

  if (cleanWabaId) {
    if (wabaResult && !wabaResult.ok) {
      warnings.push(
        `WABA lookup warning (${cleanWabaId}): ${
          wabaResult.data?.error?.message || 'Unable to read WABA details with this token.'
        }`
      );
    }

    if (wabaNumbersResult?.ok && Array.isArray(wabaNumbersResult.data?.data)) {
      const list = wabaNumbersResult.data.data;
      phoneNumbersCount = list.length;
      phoneBelongsToWaba = list.some((p) => String(p.id) === cleanPhoneId);
      if (!phoneBelongsToWaba) {
        warnings.push(
          `Phone Number ID ${cleanPhoneId} was not found under WABA ${cleanWabaId}. Confirm both IDs belong to the same WhatsApp Business Account.`
        );
      }
    }
  }

  const subscribedApps: Array<{
    id: string;
    name: string | null;
    category: string | null;
    link: string | null;
    override_callback_uri: string | null;
  }> = [];

  let currentAppSubscribed: boolean | null = null;
  let subscriptionsError: string | null = null;

  if (cleanWabaId) {
    if (subscribedResult?.ok && Array.isArray(subscribedResult.data?.data)) {
      for (const entry of subscribedResult.data.data) {
        const nested = entry?.whatsapp_business_api_data as Record<string, unknown> | undefined;
        const appInfo = (nested || entry) as Record<string, unknown>;
        if (!appInfo?.id) continue;
        subscribedApps.push({
          id: String(appInfo.id),
          name: appInfo.name ? String(appInfo.name) : null,
          category: appInfo.category ? String(appInfo.category) : null,
          link: appInfo.link ? String(appInfo.link) : null,
          override_callback_uri: entry?.override_callback_uri
            ? String(entry.override_callback_uri)
            : null,
        });
      }
      if (metaApp?.id) {
        currentAppSubscribed = subscribedApps.some((a) => a.id === metaApp.id);
        if (!currentAppSubscribed) {
          warnings.push(
            `Meta App "${metaApp.name || metaApp.id}" (${metaApp.id}) is not subscribed to WABA ${cleanWabaId}. Click "Subscribe App to WABA" so webhooks arrive.`
          );
        }
      }
    } else if (subscribedResult && !subscribedResult.ok) {
      subscriptionsError =
        subscribedResult.data?.error?.message || 'Could not inspect WABA subscribed_apps.';
    }
  }

  const expectedDigits = normalizePhoneDigits(displayPhoneNumber);
  const metaDigits = normalizePhoneDigits(phoneData.display_phone_number);
  if (expectedDigits && metaDigits && expectedDigits !== metaDigits) {
    warnings.push(
      `Display number mismatch: Meta reports "${phoneData.display_phone_number}" while form has "${displayPhoneNumber}".`
    );
  }

  const phoneStatusUpper = String(phoneData.status || '').toUpperCase();
  if (phoneStatusUpper && phoneStatusUpper !== 'CONNECTED') {
    warnings.push(`Phone status on Meta is ${phoneData.status} (expected CONNECTED).`);
  }

  const codeVerificationUpper = String(phoneData.code_verification_status || '').toUpperCase();
  if (codeVerificationUpper && codeVerificationUpper !== 'VERIFIED') {
    warnings.push(
      `Phone number code verification status is ${phoneData.code_verification_status}. Production numbers must be VERIFIED (registered via Cloud API / Business Manager).`
    );
  }

  const configuredPhoneWebhook = phoneData.webhook_configuration?.application
    ? String(phoneData.webhook_configuration.application)
    : null;
  if (
    expectedCallbackUrl &&
    expectedCallbackUrl.startsWith('https://') &&
    configuredPhoneWebhook &&
    configuredPhoneWebhook !== expectedCallbackUrl
  ) {
    warnings.push(
      `Meta webhook callback currently points to "${configuredPhoneWebhook}" instead of "${expectedCallbackUrl}".`
    );
  }

  const healthSource = phoneData.health_status || wabaResult?.data?.health_status || null;
  const blockers = extractHealthBlockers(healthSource);
  const canSendMessage = healthSource?.can_send_message
    ? String(healthSource.can_send_message)
    : null;

  return {
    success: true,
    using_saved_token: usingSavedToken,
    message: 'Successfully connected and verified with Meta WhatsApp Cloud API!',
    data: {
      id: String(phoneData.id),
      verified_name: phoneData.verified_name || null,
      display_phone_number: phoneData.display_phone_number || null,
      code_verification_status: phoneData.code_verification_status || null,
      quality_rating: phoneData.quality_rating || null,
      platform_type: phoneData.platform_type || null,
      name_status: phoneData.name_status || null,
      status: phoneData.status || null,
      messaging_limit_tier:
        phoneData.whatsapp_business_manager_messaging_limit ||
        phoneData.messaging_limit_tier ||
        null,
      webhook_configuration: phoneData.webhook_configuration || null,
      meta_app: metaApp,
      waba: cleanWabaId
        ? {
            id: cleanWabaId,
            name: wabaResult?.ok ? wabaResult.data?.name || null : null,
            account_review_status: wabaResult?.ok
              ? wabaResult.data?.account_review_status || null
              : null,
            business_verification_status: wabaResult?.ok
              ? wabaResult.data?.business_verification_status || null
              : null,
            ownership_type: wabaResult?.ok ? wabaResult.data?.ownership_type || null : null,
            currency: wabaResult?.ok ? wabaResult.data?.currency || null : null,
            message_template_namespace: wabaResult?.ok
              ? wabaResult.data?.message_template_namespace || null
              : null,
            phone_belongs_to_waba: phoneBelongsToWaba,
            phone_numbers_count: phoneNumbersCount,
          }
        : null,
      subscriptions: {
        checked: Boolean(cleanWabaId && subscribedResult?.ok),
        error: subscriptionsError,
        current_app_subscribed: currentAppSubscribed,
        apps: subscribedApps,
      },
      eligibility: {
        can_send_message: canSendMessage,
        blockers,
        warnings,
      },
    },
  };
}

export async function subscribeMetaAppToWaba({
  wabaId,
  accessToken,
  overrideCallbackUri,
  verifyToken,
}: {
  wabaId: string;
  accessToken: string;
  overrideCallbackUri?: string | null;
  verifyToken?: string | null;
}): Promise<{
  success: boolean;
  message: string;
  error?: unknown;
  data?: {
    waba_id: string;
    meta_app: { id: string; name: string | null } | null;
    subscribed_apps: Array<{
      id: string;
      name: string | null;
      category: string | null;
      link: string | null;
      override_callback_uri: string | null;
    }>;
  };
}> {
  const cleanWabaId = wabaId.trim();
  const cleanOverride = (overrideCallbackUri || '').trim();
  const cleanVerifyToken = (verifyToken || '').trim();

  if (cleanOverride && !cleanOverride.startsWith('https://')) {
    return {
      success: false,
      message: 'Override webhook callback URI must be a public HTTPS URL.',
    };
  }

  const hasOverride = Boolean(cleanOverride && cleanVerifyToken);
  const subRes = await fetch(
    `${GRAPH_BASE_URL}/${encodeURIComponent(cleanWabaId)}/subscribed_apps`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(hasOverride ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(hasOverride
        ? {
            body: JSON.stringify({
              override_callback_uri: cleanOverride,
              verify_token: cleanVerifyToken,
            }),
          }
        : {}),
      signal: AbortSignal.timeout(8000),
    }
  );
  const subData = await subRes.json().catch(() => ({}));

  if (!subRes.ok || subData?.error || subData?.success === false) {
    return {
      success: false,
      message:
        subData?.error?.error_user_msg ||
        subData?.error?.message ||
        'Meta rejected the WABA app subscription request.',
      error: subData?.error || subData,
    };
  }

  const [appRes, listRes] = await Promise.all([
    fetchGraphJson('app?fields=id,name', accessToken),
    fetchGraphJson(`${encodeURIComponent(cleanWabaId)}/subscribed_apps`, accessToken),
  ]);

  const apps: Array<{
    id: string;
    name: string | null;
    category: string | null;
    link: string | null;
    override_callback_uri: string | null;
  }> = [];

  if (listRes.ok && Array.isArray(listRes.data?.data)) {
    for (const entry of listRes.data.data) {
      const nested = entry?.whatsapp_business_api_data as Record<string, unknown> | undefined;
      const info = (nested || entry) as Record<string, unknown>;
      if (!info?.id) continue;
      apps.push({
        id: String(info.id),
        name: info.name ? String(info.name) : null,
        category: info.category ? String(info.category) : null,
        link: info.link ? String(info.link) : null,
        override_callback_uri: entry?.override_callback_uri
          ? String(entry.override_callback_uri)
          : null,
      });
    }
  }

  return {
    success: true,
    message: 'Meta App subscribed to WABA webhooks successfully.',
    data: {
      waba_id: cleanWabaId,
      meta_app:
        appRes.ok && appRes.data?.id
          ? { id: String(appRes.data.id), name: appRes.data.name || null }
          : null,
      subscribed_apps: apps,
    },
  };
}

export async function runWebhookSelfCheck({
  runtimeEnv,
  verifyToken,
}: {
  runtimeEnv: RuntimeWebhookConfig;
  verifyToken: string;
}): Promise<{
  verify_token_present: boolean;
  local_handshake: { checked: boolean; ok: boolean; status?: number; detail: string };
  public_handshake: { checked: boolean; ok: boolean; status?: number; url?: string; detail: string };
  signature_check: { ok: boolean; status: number; detail: string };
}> {
  const challenge = `bchat_probe_${crypto.randomBytes(6).toString('hex')}`;
  const cleanVerify = verifyToken.trim();
  const port = (process.env.PORT || '3000').trim();
  const origin = runtimeEnv.request_origin || '';
  const localBase = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
    ? origin
    : `http://127.0.0.1:${port}`;
  const localEndpoint = `${localBase}/api/webhooks/whatsapp`;

  const probeGet = async (baseEndpoint: string): Promise<{ ok: boolean; status?: number; detail: string }> => {
    try {
      const url = new URL(baseEndpoint);
      url.searchParams.set('hub.mode', 'subscribe');
      url.searchParams.set('hub.verify_token', cleanVerify);
      url.searchParams.set('hub.challenge', challenge);
      const res = await fetch(url.toString(), {
        method: 'GET',
        headers: { 'User-Agent': 'facebookplatform/1.0' },
        signal: AbortSignal.timeout(4000),
      });
      const text = await res.text();
      if (res.status === 200 && text === challenge) {
        return { ok: true, status: 200, detail: 'Handshake returned HTTP 200 with exact challenge.' };
      }
      return {
        ok: false,
        status: res.status,
        detail: `Returned HTTP ${res.status} (expected 200 echoing challenge).`,
      };
    } catch (err: unknown) {
      return {
        ok: false,
        detail: err instanceof Error ? err.message : 'Endpoint unreachable.',
      };
    }
  };

  let localHandshake: { checked: boolean; ok: boolean; status?: number; detail: string } = {
    checked: false,
    ok: false,
    detail: 'Skipped local handshake probe.',
  };

  if (cleanVerify) {
    const res = await probeGet(localEndpoint);
    localHandshake = { checked: true, ...res };
  } else {
    localHandshake = {
      checked: false,
      ok: false,
      detail: 'No Webhook Verify Token configured yet.',
    };
  }

  let publicHandshake: {
    checked: boolean;
    ok: boolean;
    status?: number;
    url?: string;
    detail: string;
  } = {
    checked: false,
    ok: false,
    detail: 'Public HTTPS Callback URL is not configured yet.',
  };

  if (cleanVerify && runtimeEnv.callback_url.startsWith('https://')) {
    const res = await probeGet(runtimeEnv.callback_url);
    publicHandshake = {
      checked: true,
      url: runtimeEnv.callback_url,
      ...res,
    };
  }

  // In-memory signature verification check (never executes processWebhookEvent)
  const envSecrets = getEnvMetaAppSecrets();
  const dbSecrets = await getAllAccountAppSecrets();
  const activeSecret = dbSecrets[0] || envSecrets[0] || '';

  let signatureCheck: { ok: boolean; status: number; detail: string };
  if (!activeSecret) {
    const unsignedAllowed =
      process.env.NODE_ENV !== 'production' &&
      process.env.WHATSAPP_ALLOW_UNSIGNED_WEBHOOKS === 'true';
    signatureCheck = {
      ok: unsignedAllowed,
      status: unsignedAllowed ? 200 : 503,
      detail: unsignedAllowed
        ? 'No App Secret configured (unsigned dev override enabled).'
        : 'No Meta App Secret configured in DB or META_APP_SECRET env var; incoming POST webhooks will be rejected (503).',
    };
  } else {
    const sampleBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
    const sig = `sha256=${crypto
      .createHmac('sha256', activeSecret)
      .update(sampleBody)
      .digest('hex')}`;
    const verified = await verifyMetaWebhookRequestSignature(sampleBody, sig);
    signatureCheck = {
      ok: verified.valid,
      status: verified.status,
      detail: verified.valid
        ? `X-Hub-Signature-256 verification passed (${
            dbSecrets.length > 0 && envSecrets.length > 0
              ? 'Account App Secret + server META_APP_SECRET'
              : dbSecrets.length > 0
              ? 'Account App Secret'
              : 'server META_APP_SECRET'
          }).`
        : verified.reason || 'Signature verification failed.',
    };
  }

  return {
    verify_token_present: Boolean(cleanVerify),
    local_handshake: localHandshake,
    public_handshake: publicHandshake,
    signature_check: signatureCheck,
  };
}
