import { queryOne, execute } from '@/lib/server/db';

/**
 * Masks a phone number from the start, revealing only the last 4 digits (e.g. ********1053).
 */
export function maskPhoneLast4(phone: string | null | undefined): string {
  if (!phone) return '****';
  const digits = String(phone).replace(/\D/g, '');
  const source = digits.length >= 4 ? digits : String(phone).trim();
  if (source.length <= 4) {
    return '*'.repeat(Math.max(4, source.length));
  }
  return `${'*'.repeat(source.length - 4)}${source.slice(-4)}`;
}

export interface NormalizedPhoneResult {
  valid: boolean;
  formatted: string;
  digits: string;
  error?: string;
}

/**
 * Normalizes any phone number into canonical E.164 format.
 * Automatically adds country code for 10-digit Indian mobiles (+91) or standardizes international numbers.
 */
export function normalizePhone(raw: string): NormalizedPhoneResult {
  if (!raw) {
    return { valid: false, formatted: '', digits: '', error: 'Phone number is required.' };
  }

  const str = String(raw).trim().replace(/[\s\-\(\)\.]/g, '');

  // 1. If starts with +, verify standard international digits
  if (str.startsWith('+')) {
    const digits = str.slice(1);
    if (!/^\d{7,15}$/.test(digits)) {
      return {
        valid: false,
        formatted: str,
        digits,
        error: 'Invalid international phone format. Must be + followed by 7 to 15 digits.',
      };
    }
    return { valid: true, formatted: str, digits };
  }

  // 2. If starts with 0 and has 11 digits (e.g. 09876543210), strip 0 and prefix +91
  if (str.startsWith('0') && str.length === 11 && /^[6-9]/.test(str.slice(1))) {
    const local = str.slice(1);
    return { valid: true, formatted: `+91${local}`, digits: `91${local}` };
  }

  // 3. 10 digits Indian mobile (starts with 6, 7, 8, or 9) -> Prefix +91
  if (str.length === 10 && /^[6-9]/.test(str)) {
    return { valid: true, formatted: `+91${str}`, digits: `91${str}` };
  }

  // 4. 12 digits starting with 91 (e.g. 919876543210)
  if (str.length === 12 && str.startsWith('91')) {
    return { valid: true, formatted: `+${str}`, digits: str };
  }

  // 5. Generic 7 to 15 digits
  if (/^\d{7,15}$/.test(str)) {
    return { valid: true, formatted: `+${str}`, digits: str };
  }

  return {
    valid: false,
    formatted: str,
    digits: str.replace(/\D/g, ''),
    error: 'Phone number must contain a valid country code and 7 to 15 digits.',
  };
}

export interface ExistingContactMatch {
  id: number;
  name: string;
  phone: string;
  company?: string | null;
  owner_id?: number | null;
  owner_name?: string | null;
}

/**
 * Searches the entire tenant for an existing contact matching the phone number.
 * CRITICAL: This check runs TENANT-WIDE across the database, bypassing individual
 * user visibility, ownership, tags, or chat assignment filters.
 * Even if a contact is not visible to the current agent, duplicate creation is strictly rejected.
 */
export async function findExistingContactByPhone(
  tenantId: number,
  rawPhone: string,
  excludeContactId?: number
): Promise<ExistingContactMatch | null> {
  const norm = normalizePhone(rawPhone);
  const formatted = norm.formatted;
  const digits = norm.digits;
  const rawClean = rawPhone.trim().replace(/[\s\-\(\)\.]/g, '');

  const candidateValues = Array.from(
    new Set([formatted, digits, rawClean, `+${digits}`, `91${digits}`, `+91${digits}`])
  ).filter(Boolean);

  let sql = `
    SELECT c.id, c.name, c.phone, c.company, c.owner_id, u.name as owner_name
    FROM contacts c
    LEFT JOIN users u ON c.owner_id = u.id
    WHERE c.tenant_id = ? 
      AND (
        c.phone IN (${candidateValues.map(() => '?').join(',')})
        OR REPLACE(REPLACE(REPLACE(REPLACE(c.phone, ' ', ''), '-', ''), '+', ''), '(', '') = ?
      )
  `;
  const params: any[] = [tenantId, ...candidateValues, digits];

  if (excludeContactId) {
    sql += ' AND c.id != ?';
    params.push(excludeContactId);
  }

  sql += ' LIMIT 1';

  const row = await queryOne<any>(sql, params);
  return row || null;
}
