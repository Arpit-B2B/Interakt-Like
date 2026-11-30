const mysql = require('mysql2/promise');
const crypto = require('crypto');

async function run() {
  console.log('--- Starting Line Manager Chat System Verification ---');
  const conn = await mysql.createConnection({
    host: '127.0.0.1',
    user: 'root',
    database: 'inerakt_saas',
  });

  try {
    // 1. Verify / Seed Roles
    const [roles] = await conn.query('SELECT id, name FROM roles');
    const roleMap = {};
    for (const r of roles) {
      roleMap[r.name] = r.id;
    }
    console.log('Available Roles:', roleMap);

    // 2. Ensure test users exist:
    // User 2: Vikram Malhotra (System Admin) - already exists
    // User 3: Rahul Sharma (Sales Exec) - already exists
    // We need:
    // Sales LM: Amit Verma (saleslm@abctech.com)
    // Purchase LM: Priya Patel (purchaselm@abctech.com)
    // Purchase Exec: Karan Singh (purchase@abctech.com)

    async function ensureUser(name, email, roleName, roleId) {
      const [existing] = await conn.query('SELECT id FROM users WHERE email = ?', [email]);
      let userId;
      if (existing.length > 0) {
        userId = existing[0].id;
        await conn.query('UPDATE users SET role = ?, role_id = ?, status = "active", tenant_id = 1 WHERE id = ?', [roleName, roleId, userId]);
      } else {
        const [res] = await conn.query(
          'INSERT INTO users (tenant_id, name, email, role, role_id, status, created_at, updated_at) VALUES (1, ?, ?, ?, ?, "active", NOW(), NOW())',
          [name, email, roleName, roleId]
        );
        userId = res.insertId;
      }

      // Link in user_roles
      await conn.query('DELETE FROM user_roles WHERE user_id = ?', [userId]);
      await conn.query('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)', [userId, roleId]);

      // Create a fixed API personal access token
      const tokenPlain = `test-token-${userId}`;
      const tokenHash = crypto.createHash('sha256').update(tokenPlain).digest('hex');
      await conn.query('DELETE FROM personal_access_tokens WHERE tokenable_id = ?', [userId]);
      await conn.query(
        'INSERT INTO personal_access_tokens (tokenable_type, tokenable_id, name, token, abilities, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NOW(), NOW())',
        ['App\\Models\\User', userId, 'test-token', tokenHash, '["*"]']
      );

      return { id: userId, token: tokenPlain };
    }

    const adminUser = await ensureUser('Vikram Malhotra (Admin)', 'admin@abctech.com', 'System Admin', roleMap['System Admin']);
    const salesExec = await ensureUser('Rahul Sharma (Sales Agent)', 'agent@abctech.com', 'Sales Exec', roleMap['Sales Exec']);
    const salesLM = await ensureUser('Amit Verma (Sales Line Manager)', 'saleslm@abctech.com', 'Sales LM', roleMap['Sales LM']);
    const purchaseLM = await ensureUser('Priya Patel (Purchase Line Manager)', 'purchaselm@abctech.com', 'Purchase LM', roleMap['Purchase LM']);
    const purchaseExec = await ensureUser('Karan Singh (Purchase Agent)', 'purchase@abctech.com', 'Purchase Exec', roleMap['Purchase Exec']);

    console.log('Seeded Users:');
    console.log('  System Admin:', adminUser.id);
    console.log('  Sales LM:    ', salesLM.id);
    console.log('  Sales Exec:  ', salesExec.id);
    console.log('  Purchase LM: ', purchaseLM.id);
    console.log('  Purchase Exec:', purchaseExec.id);

    // 3. Ensure test conversations exist and are assigned properly
    // Assign conversation 1 and 3 to salesExec (Rahul)
    await conn.query('UPDATE conversations SET assigned_user_id = ? WHERE id = 1', [salesExec.id]);
    await conn.query('UPDATE conversations SET assigned_user_id = ? WHERE id = 3', [salesExec.id]);

    // Ensure contact exists for new conversations
    const [contacts] = await conn.query('SELECT id FROM contacts LIMIT 5');
    const contactId = contacts[0]?.id || 1;

    // Conversation 4 assigned to adminUser
    await conn.query('UPDATE conversations SET assigned_user_id = ? WHERE id = 4', [adminUser.id]);

    // Ensure a conversation assigned to salesLM
    const [cSalesLM] = await conn.query('SELECT id FROM conversations WHERE assigned_user_id = ?', [salesLM.id]);
    let salesLMConvId;
    if (cSalesLM.length > 0) {
      salesLMConvId = cSalesLM[0].id;
    } else {
      const [res] = await conn.query(
        'INSERT INTO conversations (tenant_id, contact_id, assigned_user_id, status, unread_count, created_at, updated_at) VALUES (1, ?, ?, "open", 0, NOW(), NOW())',
        [contactId, salesLM.id]
      );
      salesLMConvId = res.insertId;
    }

    // Ensure a conversation assigned to purchaseExec
    const [cPurchaseExec] = await conn.query('SELECT id FROM conversations WHERE assigned_user_id = ?', [purchaseExec.id]);
    let purchaseExecConvId;
    if (cPurchaseExec.length > 0) {
      purchaseExecConvId = cPurchaseExec[0].id;
    } else {
      const [res] = await conn.query(
        'INSERT INTO conversations (tenant_id, contact_id, assigned_user_id, status, unread_count, created_at, updated_at) VALUES (1, ?, ?, "open", 0, NOW(), NOW())',
        [contactId, purchaseExec.id]
      );
      purchaseExecConvId = res.insertId;
    }

    // Ensure a conversation assigned to purchaseLM
    const [cPurchaseLM] = await conn.query('SELECT id FROM conversations WHERE assigned_user_id = ?', [purchaseLM.id]);
    let purchaseLMConvId;
    if (cPurchaseLM.length > 0) {
      purchaseLMConvId = cPurchaseLM[0].id;
    } else {
      const [res] = await conn.query(
        'INSERT INTO conversations (tenant_id, contact_id, assigned_user_id, status, unread_count, created_at, updated_at) VALUES (1, ?, ?, "open", 0, NOW(), NOW())',
        [contactId, purchaseLM.id]
      );
      purchaseLMConvId = res.insertId;
    }

    console.log('Conversations setup:');
    console.log(`  Sales LM Conv:      ${salesLMConvId} (assigned to ${salesLM.id})`);
    console.log(`  Sales Exec Convs:   1, 3 (assigned to ${salesExec.id})`);
    console.log(`  Purchase LM Conv:   ${purchaseLMConvId} (assigned to ${purchaseLM.id})`);
    console.log(`  Purchase Exec Conv: ${purchaseExecConvId} (assigned to ${purchaseExec.id})`);

    console.log('\n--- Database seeding & setup completed successfully! ---');
  } finally {
    await conn.end();
  }
}

run().catch((err) => {
  console.error('Setup failed:', err);
  process.exit(1);
});
