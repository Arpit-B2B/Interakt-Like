import type { WhatsAppTemplateButton, WhatsAppTemplateHeader } from '@/lib/types';

export interface DynamicButtonSlot {
  index: number;
  subType: 'url' | 'copy_code';
  label: string;
  urlTemplate?: string;
  defaultValue: string;
}

export interface MetaTemplateSendComponent {
  type: 'header' | 'body' | 'button';
  sub_type?: 'url' | 'copy_code' | 'quick_reply';
  index?: string;
  parameters: Array<Record<string, unknown>>;
}

export function extractOrderedTemplateVars(text: string | null | undefined): string[] {
  if (!text) return [];
  const matches = String(text).match(/\{\{(\d+)\}\}/g) || [];
  const unique = Array.from(new Set(matches.map((m) => m.replace(/[{}]/g, ''))));
  return unique.sort((a, b) => Number(a) - Number(b));
}

export function extractHeaderTextVariables(
  header: WhatsAppTemplateHeader | null | undefined
): string[] {
  if (!header || String(header.type || '').toUpperCase() !== 'TEXT' || !header.text) {
    return [];
  }
  return extractOrderedTemplateVars(header.text);
}

export function normalizeDynamicUrlParam(rawInput: string, urlTemplate?: string | null): string {
  const trimmed = (rawInput || '').trim();
  if (!trimmed || !urlTemplate) return trimmed;

  const placeholderMatch = urlTemplate.match(/\{\{\d+\}\}/);
  if (!placeholderMatch || placeholderMatch.index === undefined) {
    return trimmed;
  }

  const staticPrefix = urlTemplate.slice(0, placeholderMatch.index);
  if (staticPrefix && trimmed.toLowerCase().startsWith(staticPrefix.toLowerCase())) {
    return trimmed.slice(staticPrefix.length);
  }
  return trimmed;
}

export function extractDynamicButtonSlots(
  buttons: WhatsAppTemplateButton[] | null | undefined
): DynamicButtonSlot[] {
  if (!Array.isArray(buttons) || buttons.length === 0) {
    return [];
  }

  const slots: DynamicButtonSlot[] = [];

  buttons.forEach((btn, idx) => {
    const btnType = String(btn?.type || '').toUpperCase();
    if (btnType === 'URL' && btn?.url && /\{\{\d+\}\}/.test(btn.url)) {
      const rawDefault = (
        btn.url_sample ||
        (Array.isArray(btn.example) ? btn.example[0] : btn.example) ||
        ''
      )
        .toString()
        .trim();

      slots.push({
        index: idx,
        subType: 'url',
        label: btn.text || `URL Button #${idx + 1}`,
        urlTemplate: btn.url,
        defaultValue: normalizeDynamicUrlParam(rawDefault, btn.url),
      });
    } else if (btnType === 'COPY_CODE') {
      const rawCode = (
        btn.code ||
        (Array.isArray(btn.example) ? btn.example[0] : btn.example) ||
        ''
      )
        .toString()
        .trim();

      slots.push({
        index: idx,
        subType: 'copy_code',
        label: btn.text || 'Copy Offer Code',
        defaultValue: rawCode,
      });
    }
  });

  return slots;
}

export function buildTemplateButtonSendComponents(
  buttons: WhatsAppTemplateButton[] | null | undefined,
  buttonValues?: Record<string, string> | null
): MetaTemplateSendComponent[] {
  const slots = extractDynamicButtonSlots(buttons);
  const components: MetaTemplateSendComponent[] = [];

  for (const slot of slots) {
    const rawVal = buttonValues?.[String(slot.index)] ?? slot.defaultValue;
    if (slot.subType === 'url') {
      const normalized = normalizeDynamicUrlParam(String(rawVal || ''), slot.urlTemplate);
      const paramText = normalized || slot.defaultValue;
      if (paramText) {
        components.push({
          type: 'button',
          sub_type: 'url',
          index: String(slot.index),
          parameters: [{ type: 'text', text: paramText }],
        });
      }
    } else if (slot.subType === 'copy_code') {
      const codeText = String(rawVal || slot.defaultValue || '').trim();
      if (codeText) {
        components.push({
          type: 'button',
          sub_type: 'copy_code',
          index: String(slot.index),
          parameters: [{ type: 'coupon_code', coupon_code: codeText }],
        });
      }
    }
  }

  return components;
}

export function resolveRecipientTemplateValue(
  rawVal: unknown,
  recipient: { name?: string | null; phone?: string | null },
  fallbackName = 'Valued Customer'
): string {
  const str = String(rawVal ?? '').trim();
  if (!str || str === '{{contact.name}}' || str === 'Name') {
    return recipient.name || fallbackName;
  }
  if (str === '{{contact.phone}}' || str === 'Phone') {
    return recipient.phone || '';
  }
  return str
    .replace(/\{\{contact\.name\}\}/gi, recipient.name || fallbackName)
    .replace(/\{\{contact\.phone\}\}/gi, recipient.phone || '');
}

export function mergeMissingTemplateComponents({
  existingComponents,
  templateHeader,
  templateButtons,
  fallbackHeaderTextValue,
}: {
  existingComponents?: MetaTemplateSendComponent[] | null;
  templateHeader?: WhatsAppTemplateHeader | null;
  templateButtons?: WhatsAppTemplateButton[] | null;
  fallbackHeaderTextValue?: string | null;
}): MetaTemplateSendComponent[] {
  const result: MetaTemplateSendComponent[] = Array.isArray(existingComponents)
    ? [...existingComponents]
    : [];

  const headerVars = extractHeaderTextVariables(templateHeader);
  if (headerVars.length > 0) {
    const hasHeader = result.some((c) => String(c?.type || '').toLowerCase() === 'header');
    const sampleHeaderVal = (
      templateHeader?.sample_value ||
      templateHeader?.example?.header_text?.[0] ||
      fallbackHeaderTextValue ||
      ''
    )
      .toString()
      .trim();

    if (!hasHeader && sampleHeaderVal) {
      result.unshift({
        type: 'header',
        parameters: [{ type: 'text', text: sampleHeaderVal }],
      });
    }
  }

  const buttonSlots = extractDynamicButtonSlots(templateButtons);
  if (buttonSlots.length > 0) {
    const existingButtonIndices = new Set(
      result
        .filter((c) => String(c?.type || '').toLowerCase() === 'button')
        .map((c) => String(c?.index ?? '0'))
    );

    const builtButtons = buildTemplateButtonSendComponents(templateButtons, null);
    for (const btnComp of builtButtons) {
      if (!existingButtonIndices.has(String(btnComp.index ?? '0'))) {
        result.push(btnComp);
      }
    }
  }

  return result;
}
