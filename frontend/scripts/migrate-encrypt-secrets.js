const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mysql = require('mysql2/promise');

// Load .env.local if present
const envPath = path.resolve(__dirname, '../.env.local');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

const ENCRYPTED_PREFIX = 'enc:v1:';

function getEncryptionKey() {
  const raw = (process.env.TOKEN_ENCRYPTION_KEY || process.env.APP_ENCRYPTION_KEY || '').trim();
  if (!raw) {
    throw new Error('TOKEN_ENCRYPTION_KEY must be set in environment or frontend/.env.local before migrating.');
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  if (raw.startsWith('base64:')) {
    const buf = Buffer.from(raw.slice(7), 'base64');
    if (buf.length === 32) return buf;
  }
  if (raw.length < 16) {
    throw new Error('TOKEN_ENCRYPTION_KEY must be at least 16 characters.');
  }
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

function encryptSecret(plaintext) {
  if (!plaintext) return '';
  if (plaintext.startsWith(ENCRYPTED_PREFIX)) return plaintext;
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${ENCRYPTED_PREFIX}${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

async function migrate() {
  getEncryptionKey(); // validate key upfront

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USERNAME || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_DATABASE || 'inerakt_saas',
  });

  // 1. Encrypt plaintext whatsapp_accounts.encrypted_access_token rows
  const [waRows] = await conn.query('SELECT id, encrypted_access_token FROM whatsapp_accounts');
  let waMigrated = 0;
  for (const row of waRows) {
    const tok = row.encrypted_access_token;
    if (tok && tok !== 'sample_token' && !String(tok).startsWith(ENCRYPTED_PREFIX)) {
      const enc = encryptSecret(String(tok));
      await conn.execute('UPDATE whatsapp_accounts SET encrypted_access_token = ?, updated_at = NOW() WHERE id = ?', [
        enc,
        row.id,
      ]);
      waMigrated++;
    }
  }
  console.log(`Encrypted ${waMigrated} plaintext whatsapp_accounts token(s) (scanned ${waRows.length}).`);

  // 2. Encrypt any plaintext crm_integration.api_key inside tenants.settings JSON
  const [tenantRows] = await conn.query('SELECT id, settings FROM tenants');
  let crmMigrated = 0;
  for (const t of tenantRows) {
    if (!t.settings) continue;
    let parsed;
    try {
      parsed = typeof t.settings === 'string' ? JSON.parse(t.settings) : t.settings;
    } catch {
      continue;
    }
    const apiKey = parsed?.crm_integration?.api_key;
    if (apiKey && !String(apiKey).startsWith(ENCRYPTED_PREFIX)) {
      parsed.crm_integration.api_key = encryptSecret(String(apiKey));
      await conn.execute('UPDATE tenants SET settings = ?, updated_at = NOW() WHERE id = ?', [
        JSON.stringify(parsed),
        t.id,
      ]);
      crmMigrated++;
    }
  }
  console.log(`Encrypted ${crmMigrated} plaintext tenant CRM API key(s) (scanned ${tenantRows.length}).`);

  await conn.end();
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
