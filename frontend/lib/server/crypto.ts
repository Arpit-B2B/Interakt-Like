import crypto from 'crypto';

const ENCRYPTED_PREFIX = 'enc:v1:';
const ALGORITHM = 'aes-256-gcm';

function getEncryptionKey(): Buffer {
  const raw = (process.env.TOKEN_ENCRYPTION_KEY || process.env.APP_ENCRYPTION_KEY || '').trim();
  if (!raw) {
    throw new Error(
      'TOKEN_ENCRYPTION_KEY environment variable is not configured. Refusing to encrypt or decrypt secrets without a key.'
    );
  }

  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }

  if (raw.startsWith('base64:')) {
    const buf = Buffer.from(raw.slice(7), 'base64');
    if (buf.length === 32) return buf;
  }

  if (raw.length < 16) {
    throw new Error('TOKEN_ENCRYPTION_KEY must be at least 16 characters (recommended: 64-char hex key).');
  }

  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

export function isEncryptedSecret(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.startsWith(ENCRYPTED_PREFIX);
}

/**
 * Encrypt sensitive credentials at rest using AES-256-GCM.
 */
export function encryptSecret(plaintext: string): string {
  if (!plaintext) return '';
  if (isEncryptedSecret(plaintext)) {
    return plaintext;
  }

  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${ENCRYPTED_PREFIX}${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

/**
 * Decrypt credentials stored with encryptSecret().
 * Supports legacy unencrypted values during migration so existing sessions are not corrupted.
 */
export function decryptSecret(stored: string | null | undefined): string {
  if (!stored) return '';
  if (!isEncryptedSecret(stored)) {
    return stored;
  }

  const parts = stored.slice(ENCRYPTED_PREFIX.length).split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted secret format.');
  }

  const [ivB64, tagB64, dataB64] = parts;
  const key = getEncryptionKey();
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const encrypted = Buffer.from(dataB64, 'base64');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

export function maskSecret(plaintext: string | null | undefined): string | null {
  if (!plaintext || plaintext === 'sample_token') return null;
  if (plaintext.length <= 12) {
    return `${plaintext.slice(0, 2)}••••${plaintext.slice(-2)}`;
  }
  return `${plaintext.slice(0, 8)}...${plaintext.slice(-6)}`;
}

/**
 * Verify Meta Cloud API X-Hub-Signature-256 header against the raw request body.
 */
export function verifyHmacSha256Signature(
  rawBody: string | Buffer,
  signatureHeader: string | null | undefined,
  secret: string
): boolean {
  if (!signatureHeader || !secret) return false;
  const prefix = 'sha256=';
  if (!signatureHeader.startsWith(prefix)) return false;

  const receivedHex = signatureHeader.slice(prefix.length).trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(receivedHex)) {
    return false;
  }

  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');

  const receivedBuf = Buffer.from(receivedHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');

  if (receivedBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(receivedBuf, expectedBuf);
}
