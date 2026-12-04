const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    const key = match[1];
    const value = match[2].replace(/^['"]|['"]$/g, '');
    if (process.env[key] === undefined || process.env[key] === '') {
      process.env[key] = value;
    }
  }
}

function loadProjectEnv() {
  const frontendRoot = path.resolve(__dirname, '..');
  loadEnvFile(path.join(frontendRoot, '.env.local'));
  loadEnvFile(path.join(frontendRoot, '.env'));
}

async function createDbConnection() {
  loadProjectEnv();
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USERNAME || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_DATABASE || 'inerakt_saas',
    timezone: 'Z',
    dateStrings: true,
  });
  await conn.execute("SET time_zone = '+00:00'");
  return conn;
}

module.exports = {
  loadProjectEnv,
  createDbConnection,
};
