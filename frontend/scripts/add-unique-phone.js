const mysql = require('mysql2/promise');

async function main() {
  const conn = await mysql.createConnection({
    host: '127.0.0.1',
    user: 'root',
    database: 'inerakt_saas',
  });

  console.log('Connected to inerakt_saas');

  await conn.query("UPDATE contacts SET phone = '+919140902945' WHERE id = 4 AND phone = '9140902945'");
  await conn.query("UPDATE contacts SET phone = '+919800011122' WHERE id = 5 AND phone = '919800011122'");

  const [indexes] = await conn.query("SHOW INDEX FROM contacts WHERE Key_name = 'unique_tenant_phone'");
  if (indexes.length === 0) {
    await conn.query("ALTER TABLE contacts ADD UNIQUE KEY unique_tenant_phone (tenant_id, phone)");
    console.log('SUCCESS: Added UNIQUE KEY unique_tenant_phone (tenant_id, phone)');
  } else {
    console.log('UNIQUE KEY unique_tenant_phone already exists');
  }

  const [all] = await conn.query('SELECT id, tenant_id, name, phone FROM contacts');
  console.log('All contacts in database:', all);

  await conn.end();
}

main().catch((err) => {
  console.error('Migration error:', err);
  process.exit(1);
});
