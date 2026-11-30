const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

async function testAllLogins() {
  console.log('Testing authentication logic for all roles...\n');
  const conn = await mysql.createConnection({
    host: '127.0.0.1',
    user: 'root',
    database: 'inerakt_saas',
  });

  try {
    const testAccounts = [
      { role: 'System Admin', email: 'admin@abctech.com', expectedScope: 'Admin (All & Unassigned)' },
      { role: 'Operations Head', email: 'ops@abctech.com', expectedScope: 'Line Manager (Cross-department Ops)' },
      { role: 'Sales LM', email: 'saleslm@abctech.com', expectedScope: 'Line Manager (Personal & Sales Team)' },
      { role: 'Purchase LM', email: 'purchaselm@abctech.com', expectedScope: 'Line Manager (Personal & Purchase Team)' },
      { role: 'Sales Exec', email: 'agent@abctech.com', expectedScope: 'Agent (Assigned Chats Only)' },
      { role: 'Purchase Exec', email: 'purchase@abctech.com', expectedScope: 'Agent (Assigned Chats Only)' },
      // { role: 'Super Admin', email: 'superadmin@platform.com', expectedScope: 'Platform Super Admin' }, /* commented out: in-house deployment */
    ];

    for (const acc of testAccounts) {
      const [rows] = await conn.query('SELECT id, name, email, password, role, status FROM users WHERE email = ?', [acc.email]);
      if (rows.length === 0) {
        throw new Error(`User not found: ${acc.email}`);
      }
      const user = rows[0];
      const match = await bcrypt.compare('password123', user.password);
      if (!match) {
        throw new Error(`Password verification failed for ${acc.email}`);
      }
      console.log(`[PASS] ${acc.role.padEnd(16)} | Email: ${acc.email.padEnd(25)} | Password: password123 | View: ${acc.expectedScope}`);
    }

    console.log('\nAll 6 organization role credentials verified successfully!');
  } finally {
    await conn.end();
  }
}

testAllLogins().catch(err => {
  console.error(err);
  process.exit(1);
});
