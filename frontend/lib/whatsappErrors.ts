export type WhatsAppErrorCategory =
  | 'not_whatsapp_user'
  | 'undeliverable'
  | 'window_closed'
  | 'rate_limit'
  | 'policy_or_engagement'
  | 'account_restriction'
  | 'template_or_param'
  | 'media'
  | 'permission_or_auth'
  | 'transient'
  | 'unknown';

export interface WhatsAppErrorInput {
  code?: number | string | null;
  subcode?: number | string | null;
  error_subcode?: number | string | null;
  title?: string | null;
  error_user_title?: string | null;
  message?: string | null;
  error_user_msg?: string | null;
  raw_title?: string | null;
  raw_message?: string | null;
  explanation?: string | null;
  action?: string | null;
  details?: string | null;
  error_data?: {
    details?: string | null;
    messaging_product?: string | null;
  } | null;
}

export interface WhatsAppErrorCatalogEntry {
  title: string;
  shortReason: string;
  explanation: string;
  action: string;
  category: WhatsAppErrorCategory;
  isNonWhatsApp?: boolean;
  isUndeliverable?: boolean;
}

export interface ResolvedWhatsAppError {
  code: number | null;
  subcode: number | null;
  title: string;
  shortReason: string;
  explanation: string;
  action: string;
  category: WhatsAppErrorCategory;
  isNonWhatsApp: boolean;
  isUndeliverable: boolean;
  rawTitle: string | null;
  rawMessage: string | null;
  rawDetails: string | null;
  badgeLabel: string;
  formattedMessage: string;
}

export interface StoredMessageWhatsAppError {
  code: number;
  subcode?: number | null;
  title: string;
  explanation: string;
  action?: string;
  category?: WhatsAppErrorCategory;
  is_non_whatsapp?: boolean;
  is_undeliverable?: boolean;
  message: string;
  raw_title?: string | null;
  raw_message?: string | null;
  details?: string | null;
}

const NON_WHATSAPP_EXPLANATION =
  'This phone number is not registered on WhatsApp or cannot receive WhatsApp messages.';

const WHATSAPP_ERROR_CATALOG: Record<number, WhatsAppErrorCatalogEntry> = {
  131026: {
    title: 'Not a WhatsApp user / Undeliverable',
    shortReason: 'Not a WhatsApp user / Undeliverable',
    explanation: NON_WHATSAPP_EXPLANATION,
    action:
      'Confirm the phone number is active on WhatsApp, includes the correct country code, and that the recipient has accepted WhatsApp Terms of Service.',
    category: 'not_whatsapp_user',
    isNonWhatsApp: true,
    isUndeliverable: true,
  },
  131030: {
    title: 'Recipient not in allowed list',
    shortReason: 'Not in allowed list / Undeliverable',
    explanation:
      'This phone number is not registered on WhatsApp or cannot receive WhatsApp messages from this account (in Meta test mode, recipients must be added to your allowed list).',
    action:
      'Add this recipient phone number in Meta App Dashboard → WhatsApp → API Setup → Manage phone number list, or switch to a live production WhatsApp number.',
    category: 'not_whatsapp_user',
    isNonWhatsApp: true,
    isUndeliverable: true,
  },
  130472: {
    title: 'Excluded by WhatsApp experiment',
    shortReason: 'WhatsApp experiment holdout',
    explanation:
      'Meta blocked delivery because this recipient phone number is part of a WhatsApp delivery experiment.',
    action:
      'Do not retry sending this marketing template right now. You can reply if the customer messages your business directly.',
    category: 'policy_or_engagement',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  131047: {
    title: '24-hour service window closed',
    shortReason: '24h window closed',
    explanation:
      'More than 24 hours have passed since the customer last replied. Free-form messages cannot be sent until they reply.',
    action:
      'Use "Send Template" to dispatch an approved WhatsApp template message and re-open the conversation.',
    category: 'window_closed',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  131049: {
    title: 'Blocked by Meta engagement limit',
    shortReason: 'Meta engagement limit',
    explanation:
      'Meta did not deliver this marketing message to maintain healthy ecosystem engagement (per-user marketing template cap reached).',
    action:
      'Wait before sending another promotional template to this contact, or wait for an inbound customer reply.',
    category: 'policy_or_engagement',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  131051: {
    title: 'Unsupported message type',
    shortReason: 'Unsupported message type',
    explanation:
      'WhatsApp Cloud API does not support this message payload or media type.',
    action:
      'Send standard text, an approved template, or a supported image, H.264 MP4 video, audio, or PDF document.',
    category: 'template_or_param',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  131031: {
    title: 'WhatsApp Business account locked',
    shortReason: 'Business account locked',
    explanation:
      'Your WhatsApp Business Account has been restricted or locked by Meta and cannot send messages.',
    action:
      'Open Meta Business Manager → Account Quality to review the policy notice, verify business details, or submit an appeal.',
    category: 'account_restriction',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  131056: {
    title: 'Recipient rate limit reached',
    shortReason: 'Pair rate limit hit',
    explanation:
      'Too many messages were sent to this recipient phone number in a short period of time.',
    action:
      'Wait a few minutes before sending another message to this contact.',
    category: 'rate_limit',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  131008: {
    title: 'Missing required parameter',
    shortReason: 'Missing required parameter',
    explanation:
      'A required message parameter, recipient field, or template placeholder value was missing.',
    action:
      'Verify all template variables, media headers, and the recipient phone number before resending.',
    category: 'template_or_param',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  131009: {
    title: 'Invalid phone number or parameter',
    shortReason: 'Invalid phone / parameter',
    explanation:
      'A parameter value (such as the recipient phone number format or a template variable) is invalid.',
    action:
      'Verify the phone number uses valid E.164 international format with country code and check template inputs.',
    category: 'template_or_param',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  131021: {
    title: 'Recipient cannot be sender',
    shortReason: 'Recipient matches sender',
    explanation:
      'You cannot send a WhatsApp message to your own business phone number.',
    action:
      'Send to a customer phone number different from your connected WhatsApp Business number.',
    category: 'undeliverable',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  131042: {
    title: 'Meta billing / payment issue',
    shortReason: 'Payment eligibility issue',
    explanation:
      'Your WhatsApp Business Account has a missing or failed payment method blocking template/message delivery.',
    action:
      'Add or update a valid payment method in Meta Business Manager → Billing & Payments for your WABA.',
    category: 'account_restriction',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  131045: {
    title: 'Phone number registration error',
    shortReason: 'Sender registration issue',
    explanation:
      'Your sender WhatsApp phone number certificate or registration is invalid or incomplete.',
    action:
      'Re-register the phone number in Meta WhatsApp Manager or verify its two-step PIN.',
    category: 'account_restriction',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  131048: {
    title: 'Spam rate limit reached',
    shortReason: 'Spam rate limit hit',
    explanation:
      'Meta throttled outbound messages because too many recent messages were blocked or marked as spam.',
    action:
      'Pause bulk campaigns, check phone quality rating in WhatsApp Manager, and message only opted-in contacts.',
    category: 'rate_limit',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  131052: {
    title: 'Media download failed',
    shortReason: 'Media download failed',
    explanation:
      'WhatsApp servers could not download the attached media file from the provided URL.',
    action:
      'Ensure the media URL is publicly accessible over HTTPS or upload the file directly.',
    category: 'media',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  131053: {
    title: 'Unsupported or oversized media',
    shortReason: 'Media upload / format error',
    explanation:
      'WhatsApp rejected the attached media because its codec, format, or file size does not meet Meta guidelines.',
    action:
      'Use JPEG/PNG images (<= 5 MB), H.264/AAC MP4 videos (<= 16 MB), or supported PDF/Office files (<= 25 MB).',
    category: 'media',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  131058: {
    title: 'Sandbox template not allowed',
    shortReason: 'Sandbox template blocked',
    explanation:
      'The hello_world sample template is restricted to Meta public sandbox numbers.',
    action:
      'Select one of your approved custom business templates instead.',
    category: 'template_or_param',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  131000: {
    title: 'Meta temporary delivery error',
    shortReason: 'Temporary Meta error',
    explanation:
      'WhatsApp encountered a temporary internal error while processing this message.',
    action:
      'Retry sending the message in a moment.',
    category: 'transient',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  131005: {
    title: 'WhatsApp permission denied',
    shortReason: 'Permission denied',
    explanation:
      'Your Meta access token does not have permission to send messages from this WhatsApp Business phone number.',
    action:
      'Check system user permissions and WhatsApp Business Account token scopes in Meta Business Manager.',
    category: 'permission_or_auth',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  131016: {
    title: 'WhatsApp service unavailable',
    shortReason: 'Service unavailable',
    explanation:
      'Meta WhatsApp Cloud API is temporarily unavailable.',
    action:
      'Wait a short time and retry sending.',
    category: 'transient',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  132000: {
    title: 'Template parameter count mismatch',
    shortReason: 'Template parameter mismatch',
    explanation:
      'The number of template variables sent did not match the approved WhatsApp template definition.',
    action:
      'Verify every header, body, and button placeholder matches the template structure.',
    category: 'template_or_param',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  132001: {
    title: 'Template does not exist or not approved',
    shortReason: 'Template unavailable',
    explanation:
      'The selected WhatsApp template name or language could not be found or is not approved on Meta.',
    action:
      'Sync templates from Meta and confirm the template status is Approved for the selected language.',
    category: 'template_or_param',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  132005: {
    title: 'Template translated text too long',
    shortReason: 'Template text too long',
    explanation:
      'The rendered template content exceeded Meta WhatsApp character limits.',
    action:
      'Shorten dynamic variable values and resend.',
    category: 'template_or_param',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  132007: {
    title: 'Template policy violation',
    shortReason: 'Template policy blocked',
    explanation:
      'The template format or content violated Meta WhatsApp Business Messaging Policy.',
    action:
      'Review the template status in Meta WhatsApp Manager and submit an updated template.',
    category: 'template_or_param',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  132012: {
    title: 'Template parameter format mismatch',
    shortReason: 'Invalid template format',
    explanation:
      'A template parameter value (such as currency, date, URL, or media header) did not match the expected format.',
    action:
      'Check media URLs, header text, and dynamic button URLs before resending.',
    category: 'template_or_param',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  132015: {
    title: 'Template paused by Meta',
    shortReason: 'Template paused',
    explanation:
      'This WhatsApp template is temporarily paused by Meta due to low quality or user feedback.',
    action:
      'Wait for the pause to lift or switch to a different approved template.',
    category: 'template_or_param',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  132016: {
    title: 'Template disabled by Meta',
    shortReason: 'Template disabled',
    explanation:
      'Meta permanently disabled this template due to repeated negative feedback.',
    action:
      'Create and approve a new template with improved messaging.',
    category: 'template_or_param',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  133010: {
    title: 'Business phone number not registered',
    shortReason: 'Sender phone not registered',
    explanation:
      'Your WhatsApp Business sender phone number is not registered on Cloud API.',
    action:
      'Complete phone number registration in Meta WhatsApp Manager or Settings → WhatsApp Cloud API.',
    category: 'account_restriction',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  190: {
    title: 'WhatsApp access token expired',
    shortReason: 'Access token invalid/expired',
    explanation:
      'The Meta Graph API access token has expired or been revoked.',
    action:
      'Generate a permanent System User token in Meta Business Manager and reconnect WhatsApp in Settings.',
    category: 'permission_or_auth',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  100: {
    title: 'Invalid WhatsApp API parameter',
    shortReason: 'Invalid API parameter',
    explanation:
      'Meta rejected one of the API request parameters (such as phone number format, template component, or media reference).',
    action:
      'Check the recipient phone number format and template component values.',
    category: 'template_or_param',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
};

const WHATSAPP_SUBCODE_CATALOG: Record<string, Partial<WhatsAppErrorCatalogEntry>> = {
  '131026:2494073': {
    title: 'Not a WhatsApp user / Undeliverable',
    shortReason: 'Not a WhatsApp user / Undeliverable',
    explanation: NON_WHATSAPP_EXPLANATION,
    action:
      'Verify the phone number is registered on WhatsApp with the right country code before retrying.',
    category: 'not_whatsapp_user',
    isNonWhatsApp: true,
    isUndeliverable: true,
  },
  '131026:2494010': {
    title: 'Not a WhatsApp user / Undeliverable',
    shortReason: 'Not a WhatsApp user / Undeliverable',
    explanation:
      'This phone number is not registered on WhatsApp or cannot receive WhatsApp messages (outdated WhatsApp client or Terms of Service not yet accepted).',
    action:
      'Ask the recipient to update WhatsApp and accept the latest Terms of Service, or confirm they use WhatsApp on this number.',
    category: 'not_whatsapp_user',
    isNonWhatsApp: true,
    isUndeliverable: true,
  },
  '131026:2494038': {
    title: 'Not a WhatsApp user / Undeliverable',
    shortReason: 'Not a WhatsApp user / Undeliverable',
    explanation: NON_WHATSAPP_EXPLANATION,
    category: 'not_whatsapp_user',
    isNonWhatsApp: true,
    isUndeliverable: true,
  },
  '100:33': {
    title: 'Invalid phone number or recipient ID',
    shortReason: 'Invalid phone number',
    explanation:
      'The recipient phone number or WhatsApp Phone Number ID is invalid or does not exist.',
    action:
      'Verify the contact phone number includes a valid country code and check your connected Phone Number ID.',
    category: 'template_or_param',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  '100:2388093': {
    title: 'Missing or invalid template header media',
    shortReason: 'Invalid template header',
    explanation:
      'Meta rejected the template header handle or media attachment parameter.',
    action:
      'Re-upload the header image/video/document or select a valid public HTTPS media URL.',
    category: 'media',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
  '131042:2388001': {
    title: 'Meta billing / payment issue',
    shortReason: 'WABA payment required',
    explanation:
      'Your WhatsApp Business Account requires an active payment method before delivering business-initiated templates.',
    action:
      'Add a payment method in Meta Business Manager → Billing & Payments.',
    category: 'account_restriction',
    isNonWhatsApp: false,
    isUndeliverable: true,
  },
};

function parsePositiveInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.trunc(value);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : null;
    }
  }
  return null;
}

function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function extractMetaErrorCodes(
  input: WhatsAppErrorInput | string | null | undefined
): { code: number | null; subcode: number | null } {
  if (!input) return { code: null, subcode: null };

  if (typeof input === 'string') {
    const codeMatch =
      input.match(/\[#(\d{2,7})\]/) ||
      input.match(/\(#(\d{2,7})\)/) ||
      input.match(/#(\d{3,7})\b/) ||
      input.match(/\b(?:error\s*code|code)\s*[:=#]?\s*(\d{3,7})\b/i);
    const subcodeMatch = input.match(/\bsubcode\s*[:=#]?\s*(\d{3,10})\b/i);
    return {
      code: codeMatch ? parsePositiveInt(codeMatch[1]) : null,
      subcode: subcodeMatch ? parsePositiveInt(subcodeMatch[1]) : null,
    };
  }

  let code = parsePositiveInt(input.code);
  let subcode = parsePositiveInt(input.subcode ?? input.error_subcode);

  const combinedText = [
    cleanText(input.raw_message),
    cleanText(input.message),
    cleanText(input.details),
    cleanText(input.error_data?.details),
    cleanText(input.raw_title),
    cleanText(input.title),
  ]
    .filter(Boolean)
    .join(' ');

  if (!code && combinedText) {
    const codeMatch =
      combinedText.match(/\[#(\d{2,7})\]/) ||
      combinedText.match(/\(#(\d{2,7})\)/) ||
      combinedText.match(/#(\d{3,7})\b/) ||
      combinedText.match(/\b(?:error\s*code|code)\s*[:=#]?\s*(\d{3,7})\b/i);
    if (codeMatch) {
      code = parsePositiveInt(codeMatch[1]);
    }
  }

  if (!subcode && combinedText) {
    const subcodeMatch = combinedText.match(/\bsubcode\s*[:=#]?\s*(\d{3,10})\b/i);
    if (subcodeMatch) {
      subcode = parsePositiveInt(subcodeMatch[1]);
    }
  }

  return { code, subcode };
}

function inferFallbackCodeFromText(text: string): number | null {
  const lower = text.toLowerCase();
  if (!lower) return null;

  if (
    lower.includes('not a whatsapp user') ||
    lower.includes('not registered on whatsapp') ||
    lower.includes('not on whatsapp') ||
    lower.includes('incapable of receiving') ||
    lower.includes('message undeliverable') ||
    lower.includes('recipient cannot receive whatsapp')
  ) {
    return 131026;
  }
  if (lower.includes('allowed list') || lower.includes('not in allowed')) {
    return 131030;
  }
  if (lower.includes('experiment')) {
    return 130472;
  }
  if (
    lower.includes('re-engagement') ||
    lower.includes('reengagement') ||
    lower.includes('24-hour') ||
    lower.includes('24 hour') ||
    lower.includes('service window')
  ) {
    return 131047;
  }
  if (lower.includes('healthy ecosystem') || lower.includes('engagement limit')) {
    return 131049;
  }
  if (lower.includes('unsupported message type')) {
    return 131051;
  }
  if (lower.includes('account has been locked') || lower.includes('account locked')) {
    return 131031;
  }
  if (lower.includes('pair rate limit')) {
    return 131056;
  }
  if (lower.includes('required parameter is missing')) {
    return 131008;
  }
  return null;
}

export function resolveWhatsAppError(
  input: WhatsAppErrorInput | string | null | undefined
): ResolvedWhatsAppError {
  const isStringInput = typeof input === 'string';
  const obj: WhatsAppErrorInput = isStringInput ? { message: input } : input || {};

  const { code: extractedCode, subcode } = extractMetaErrorCodes(input);

  const rawTitle = cleanText(obj.raw_title ?? obj.error_user_title ?? obj.title);
  const rawMessage = cleanText(obj.raw_message ?? obj.error_user_msg ?? obj.message);
  const rawDetails = cleanText(obj.details ?? obj.error_data?.details);

  const diagnosticBlob = [rawTitle, rawMessage, rawDetails].filter(Boolean).join(' ');
  const inferredCode = extractedCode ?? inferFallbackCodeFromText(diagnosticBlob);

  const baseEntry = inferredCode ? WHATSAPP_ERROR_CATALOG[inferredCode] : undefined;
  const subcodeKey = inferredCode && subcode ? `${inferredCode}:${subcode}` : null;
  const subcodeOverride = subcodeKey ? WHATSAPP_SUBCODE_CATALOG[subcodeKey] : undefined;

  const entry: WhatsAppErrorCatalogEntry | null = baseEntry
    ? {
        ...baseEntry,
        ...(subcodeOverride || {}),
      }
    : null;

  const code = extractedCode ?? (entry ? inferredCode : null);

  if (entry) {
    const badgeLabel = code
      ? `${entry.shortReason} (#${code})`
      : entry.shortReason;

    const subcodeNote = subcode ? ` (Subcode: ${subcode})` : '';
    const codePrefix = code ? `[#${code}${subcode ? `:${subcode}` : ''}] ` : '';
    const formattedMessage = `${codePrefix}${entry.title} — ${entry.explanation}${
      rawDetails &&
      !rawDetails.toLowerCase().includes('undeliverable') &&
      !entry.explanation.toLowerCase().includes(rawDetails.toLowerCase())
        ? ` (${rawDetails})`
        : subcodeNote && !codePrefix.includes(String(subcode))
          ? subcodeNote
          : ''
    }`;

    return {
      code,
      subcode,
      title: entry.title,
      shortReason: entry.shortReason,
      explanation: entry.explanation,
      action: entry.action,
      category: entry.category,
      isNonWhatsApp: Boolean(entry.isNonWhatsApp),
      isUndeliverable: entry.isUndeliverable ?? true,
      rawTitle,
      rawMessage,
      rawDetails,
      badgeLabel,
      formattedMessage,
    };
  }

  const fallbackTitle = rawTitle || 'WhatsApp Delivery Failure';
  const fallbackExplanation =
    rawDetails && rawMessage && rawDetails !== rawMessage
      ? `${rawMessage} (${rawDetails})`
      : rawMessage || rawDetails || 'Meta Cloud API could not deliver this message.';

  const badgeLabel = code ? `${fallbackTitle} (#${code})` : fallbackTitle;
  const codePrefix = code ? `[#${code}${subcode ? `:${subcode}` : ''}] ` : '';
  const formattedMessage = fallbackExplanation.startsWith(codePrefix)
    ? fallbackExplanation
    : `${codePrefix}${fallbackExplanation}`;

  return {
    code,
    subcode,
    title: fallbackTitle,
    shortReason: fallbackTitle,
    explanation: fallbackExplanation,
    action:
      'Check the recipient phone number, WhatsApp Cloud API settings, and Meta Business Manager diagnostics before retrying.',
    category: 'unknown',
    isNonWhatsApp: false,
    isUndeliverable: true,
    rawTitle,
    rawMessage,
    rawDetails,
    badgeLabel,
    formattedMessage,
  };
}

export function buildStoredMessageError(
  input: WhatsAppErrorInput | string | null | undefined
): StoredMessageWhatsAppError {
  const resolved = resolveWhatsAppError(input);
  return {
    code: resolved.code ?? 0,
    subcode: resolved.subcode,
    title: resolved.title,
    explanation: resolved.explanation,
    action: resolved.action,
    category: resolved.category,
    is_non_whatsapp: resolved.isNonWhatsApp,
    is_undeliverable: resolved.isUndeliverable,
    message: resolved.explanation,
    raw_title: resolved.rawTitle,
    raw_message: resolved.rawMessage,
    details: resolved.rawDetails,
  };
}

export function formatWhatsAppErrorLine(
  input: WhatsAppErrorInput | string | null | undefined
): string {
  return resolveWhatsAppError(input).formattedMessage;
}

export function isNonWhatsAppRecipientError(
  input: WhatsAppErrorInput | string | null | undefined
): boolean {
  return resolveWhatsAppError(input).isNonWhatsApp;
}

export interface ResolvedCaughtWhatsAppError {
  isWhatsAppError: boolean;
  message: string;
  resolved: ResolvedWhatsAppError;
}

export function resolveCaughtWhatsAppError(
  err: unknown,
  fallbackMessage = 'Request failed'
): ResolvedCaughtWhatsAppError {
  const errObj =
    typeof err === 'object' && err !== null
      ? (err as { message?: unknown; data?: { meta_error?: WhatsAppErrorInput | string | null } })
      : null;
  const rawMessage =
    typeof errObj?.message === 'string' && errObj.message.trim()
      ? errObj.message.trim()
      : fallbackMessage;
  const rawMetaErr = errObj?.data?.meta_error ?? null;
  const resolved = rawMetaErr ? resolveWhatsAppError(rawMetaErr) : resolveWhatsAppError(rawMessage);
  const isWhatsAppError = Boolean(
    rawMetaErr ||
      resolved.code !== null ||
      resolved.isNonWhatsApp ||
      resolved.category !== 'unknown'
  );
  return {
    isWhatsAppError,
    message: isWhatsAppError ? resolved.explanation : rawMessage,
    resolved,
  };
}
