const mysql = require('mysql2/promise');

/**
 * Migration:
 * Add per-user `can_send_campaigns` flag (default 1 = enabled) to `users` table
 * so System Admin / Admin users can enable or disable Campaign & Contact Group access per user.
 */
async function migrate() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USERNAME || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_DATABASE || 'inerakt_saas',
  });

  try {
    console.log('Checking users.can_send_campaigns column...');
    const [cols] = await conn.query("SHOW COLUMNS FROM users LIKE 'can_send_campaigns'");
    if (cols.length === 0) {
      await conn.execute(
        'ALTER TABLE users ADD COLUMN can_send_campaigns TINYINT(1) NOT NULL DEFAULT 1 AFTER status'
      );
      console.log('+ Added can_send_campaigns column to users table');
    } else {
      console.log('= users.can_send_campaigns column already exists');
    }

    await conn.execute('UPDATE users SET can_send_campaigns = 1 WHERE can_send_campaigns IS NULL');
    console.log('Done.');
  } finally {
    await conn.end();
  }
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
