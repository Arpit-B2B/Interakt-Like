const { createDbConnection } = require('./_db');

async function migrate() {
  let conn;
  try {
    conn = await createDbConnection();
    console.log('Ensuring login_otps table...');

    await conn.execute(`
      CREATE TABLE IF NOT EXISTS login_otps (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        tenant_id BIGINT UNSIGNED NULL,
        user_id BIGINT UNSIGNED NOT NULL,
        challenge_hash CHAR(64) NOT NULL,
        otp_hash CHAR(64) NOT NULL,
        email VARCHAR(255) NOT NULL,
        attempts INT UNSIGNED NOT NULL DEFAULT 0,
        max_attempts INT UNSIGNED NOT NULL DEFAULT 5,
        resend_count INT UNSIGNED NOT NULL DEFAULT 0,
        last_sent_at DATETIME NOT NULL,
        expires_at DATETIME NOT NULL,
        consumed_at DATETIME NULL,
        ip_address VARCHAR(64) NULL,
        user_agent VARCHAR(255) NULL,
        created_at DATETIME NOT NULL,
        UNIQUE KEY uq_login_otps_challenge_hash (challenge_hash),
        KEY idx_login_otps_user_active (user_id, consumed_at, expires_at),
        CONSTRAINT fk_login_otps_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    console.log('+ login_otps table ready.');
  } finally {
    if (conn) await conn.end();
  }
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
