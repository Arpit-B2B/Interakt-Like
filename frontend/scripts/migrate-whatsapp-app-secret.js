const { createDbConnection } = require('./_db');

/**
 * Migration:
 * Add optional `encrypted_app_secret` column to `whatsapp_accounts` so each tenant/number
 * can store an encrypted Meta Developer App Secret directly when migrating between Meta Apps.
 */
async function migrate() {
  const conn = await createDbConnection();

  try {
    console.log('Checking whatsapp_accounts.encrypted_app_secret column...');
    const [cols] = await conn.query(
      "SHOW COLUMNS FROM whatsapp_accounts LIKE 'encrypted_app_secret'"
    );
    if (cols.length === 0) {
      await conn.execute(
        'ALTER TABLE whatsapp_accounts ADD COLUMN encrypted_app_secret TEXT NULL AFTER encrypted_access_token'
      );
      console.log('+ Added encrypted_app_secret column to whatsapp_accounts table');
    } else {
      console.log('= whatsapp_accounts.encrypted_app_secret column already exists');
    }
    console.log('Done.');
  } finally {
    await conn.end();
  }
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
