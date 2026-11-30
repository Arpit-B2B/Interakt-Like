const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

async function seed() {
  console.log('Seeding login passwords for all premade roles...');
  const conn = await mysql.createConnection({
    host: '127.0.0.1',
    user: 'root',
    database: 'inerakt_saas',
  });

  try {
    const passwordHash = await bcrypt.hash('password123', 12);

    const rolesMap = {
      'System Admin': 1,
      'Operations Head': 2,
      'Sales LM': 3,
      'Purchase LM': 4,
      'Sales Exec': 5,
      'Purchase Exec': 6,
    };

    const usersToEnsure = [
      /* Super Admin / SaaS multi-tenant role commented out for in-house organization deployment
      {
        email: 'superadmin@platform.com',
        name: 'SaaS Super Admin',
        role: 'super_admin',
        role_id: null,
      },
      */
      {
        email: 'admin@abctech.com',
        name: 'Vikram Malhotra (Admin)',
        role: 'System Admin',
        role_id: rolesMap['System Admin'],
      },
      {
        email: 'ops@abctech.com',
        name: 'Sanjay Verma (Operations Head)',
        role: 'Operations Head',
        role_id: rolesMap['Operations Head'],
      },
      {
        email: 'saleslm@abctech.com',
        name: 'Amit Verma (Sales Line Manager)',
        role: 'Sales LM',
        role_id: rolesMap['Sales LM'],
      },
      {
        email: 'purchaselm@abctech.com',
        name: 'Priya Patel (Purchase Line Manager)',
        role: 'Purchase LM',
        role_id: rolesMap['Purchase LM'],
      },
      {
        email: 'agent@abctech.com',
        name: 'Rahul Sharma (Sales Agent)',
        role: 'Sales Exec',
        role_id: rolesMap['Sales Exec'],
      },
      {
        email: 'purchase@abctech.com',
        name: 'Karan Singh (Purchase Agent)',
        role: 'Purchase Exec',
        role_id: rolesMap['Purchase Exec'],
      },
    ];

    for (const u of usersToEnsure) {
      const [existing] = await conn.query('SELECT id FROM users WHERE email = ?', [u.email]);
      let userId;
      if (existing.length > 0) {
        userId = existing[0].id;
        await conn.query(
          'UPDATE users SET name = ?, role = ?, role_id = ?, password = ?, status = "active", tenant_id = 1, updated_at = NOW() WHERE id = ?',
          [u.name, u.role, u.role_id, passwordHash, userId]
        );
      } else {
        const [res] = await conn.query(
          'INSERT INTO users (tenant_id, name, email, role, role_id, password, status, created_at, updated_at) VALUES (1, ?, ?, ?, ?, ?, "active", NOW(), NOW())',
          [u.name, u.email, u.role, u.role_id, passwordHash]
        );
        userId = res.insertId;
      }

      if (u.role_id) {
        await conn.query('DELETE FROM user_roles WHERE user_id = ?', [userId]);
        await conn.query('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)', [userId, u.role_id]);
      }
      console.log(`[OK] User: ${u.email} (${u.role}) -> Password set to 'password123'`);
    }

    console.log('\nAll users successfully updated with password: password123');
  } finally {
    await conn.end();
  }
}

seed().catch((err) => {
  console.error('Seed error:', err);
  process.exit(1);
});
