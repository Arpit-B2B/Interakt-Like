const { createDbConnection } = require('./_db');

async function migrate() {
  const conn = await createDbConnection();

  console.log('--- Starting Migration: Contact Groups, Campaigns & RBAC Enhancements ---');

  // 1. Create contact_groups table
  await conn.execute(`
    CREATE TABLE IF NOT EXISTS contact_groups (
      id INT AUTO_INCREMENT PRIMARY KEY,
      tenant_id BIGINT UNSIGNED NOT NULL,
      name VARCHAR(255) NOT NULL,
      description TEXT NULL,
      color VARCHAR(50) DEFAULT '#10B981',
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_tenant_id (tenant_id),
      UNIQUE KEY unique_tenant_group_name (tenant_id, name)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);
  console.log('✓ contact_groups table verified/created');

  // 2. Create contact_group_members table
  await conn.execute(`
    CREATE TABLE IF NOT EXISTS contact_group_members (
      id INT AUTO_INCREMENT PRIMARY KEY,
      tenant_id BIGINT UNSIGNED NOT NULL,
      group_id INT NOT NULL,
      contact_id BIGINT UNSIGNED NOT NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY unique_group_contact (group_id, contact_id),
      INDEX idx_contact (contact_id),
      INDEX idx_group (group_id),
      INDEX idx_tenant (tenant_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);
  console.log('✓ contact_group_members table verified/created');

  // 3. Update campaigns table with additional metadata columns
  const [campCols] = await conn.query('DESCRIBE campaigns');
  const campColNames = campCols.map((c) => c.Field);

  if (!campColNames.includes('description')) {
    await conn.execute('ALTER TABLE campaigns ADD COLUMN description TEXT NULL AFTER name');
    console.log('✓ Added description to campaigns');
  }
  if (!campColNames.includes('template_params')) {
    await conn.execute('ALTER TABLE campaigns ADD COLUMN template_params JSON NULL AFTER description');
    console.log('✓ Added template_params to campaigns');
  }
  if (!campColNames.includes('target_type')) {
    await conn.execute("ALTER TABLE campaigns ADD COLUMN target_type VARCHAR(50) DEFAULT 'all' AFTER template_params");
    console.log('✓ Added target_type to campaigns');
  }
  if (!campColNames.includes('target_ids')) {
    await conn.execute('ALTER TABLE campaigns ADD COLUMN target_ids JSON NULL AFTER target_type');
    console.log('✓ Added target_ids to campaigns');
  }
  if (!campColNames.includes('started_at')) {
    await conn.execute('ALTER TABLE campaigns ADD COLUMN started_at TIMESTAMP NULL AFTER scheduled_at');
    console.log('✓ Added started_at to campaigns');
  }
  if (!campColNames.includes('completed_at')) {
    await conn.execute('ALTER TABLE campaigns ADD COLUMN completed_at TIMESTAMP NULL AFTER started_at');
    console.log('✓ Added completed_at to campaigns');
  }

  // 4. Update campaign_recipients table
  const [crCols] = await conn.query('DESCRIBE campaign_recipients');
  const crColNames = crCols.map((c) => c.Field);

  if (!crColNames.includes('phone')) {
    await conn.execute('ALTER TABLE campaign_recipients ADD COLUMN phone VARCHAR(50) NULL AFTER contact_id');
    console.log('✓ Added phone to campaign_recipients');
  }
  if (!crColNames.includes('message_id')) {
    await conn.execute('ALTER TABLE campaign_recipients ADD COLUMN message_id BIGINT UNSIGNED NULL AFTER phone');
    console.log('✓ Added message_id to campaign_recipients');
  }
  if (!crColNames.includes('meta_message_id')) {
    await conn.execute('ALTER TABLE campaign_recipients ADD COLUMN meta_message_id VARCHAR(255) NULL AFTER message_id');
    console.log('✓ Added meta_message_id to campaign_recipients');
  }
  if (!crColNames.includes('rendered_message')) {
    await conn.execute('ALTER TABLE campaign_recipients ADD COLUMN rendered_message TEXT NULL AFTER meta_message_id');
    console.log('✓ Added rendered_message to campaign_recipients');
  }

  // 5. Seed new permissions
  const newPermissions = [
    {
      name: 'assign_chats',
      display_name: 'Assign & Reassign Chats',
      category: 'Inbox & Messaging',
      description: 'Can assign, reassign, or unassign customer conversations.',
    },
    {
      name: 'manage_campaigns',
      display_name: 'Create & Manage Campaigns',
      category: 'Campaigns & Broadcasts',
      description: 'Can create, preview, schedule, and execute WhatsApp broadcast campaigns.',
    },
    {
      name: 'manage_groups',
      display_name: 'Manage Contact Groups',
      category: 'CRM Contacts',
      description: 'Can create, edit, delete, and organize contacts into groups.',
    },
  ];

  for (const p of newPermissions) {
    await conn.execute(
      `INSERT INTO permissions (name, display_name, category, description)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE display_name = VALUES(display_name), category = VALUES(category), description = VALUES(description)`,
      [p.name, p.display_name, p.category, p.description]
    );
  }
  console.log('✓ Seeded assign_chats, manage_campaigns, manage_groups permissions');

  // Grant new permissions to System Admin and Operations Head
  const [allPerms] = await conn.query("SELECT id, name FROM permissions WHERE name IN ('assign_chats', 'manage_campaigns', 'manage_groups')");
  const [adminRoles] = await conn.query("SELECT id, name FROM roles WHERE name IN ('System Admin', 'Operations Head')");

  for (const role of adminRoles) {
    for (const perm of allPerms) {
      await conn.execute(
        'INSERT IGNORE INTO role_has_permissions (role_id, permission_id) VALUES (?, ?)',
        [role.id, perm.id]
      );
    }
  }
  console.log('✓ Granted permissions to System Admin and Operations Head roles');

  // Seed sample contact groups if none exist for tenant 1
  const [existingGroups] = await conn.query('SELECT COUNT(*) as count FROM contact_groups WHERE tenant_id = 1');
  if (existingGroups[0].count === 0) {
    const sampleGroups = [
      { name: 'VIP Buyers', description: 'High-value enterprise decision makers and repetitive bulk buyers', color: '#8B5CF6' },
      { name: 'Hardware Leads', description: 'Inbound prospects inquiring about laptop, scanner, and printer quotation', color: '#3B82F6' },
      { name: 'Payment Follow-ups', description: 'Customers with pending purchase orders or invoices due this week', color: '#F59E0B' },
    ];

    for (const g of sampleGroups) {
      const [res] = await conn.execute(
        'INSERT INTO contact_groups (tenant_id, name, description, color) VALUES (1, ?, ?, ?)',
        [g.name, g.description, g.color]
      );
      const groupId = res.insertId;

      // Attach sample contacts
      const [contacts] = await conn.query('SELECT id FROM contacts WHERE tenant_id = 1 LIMIT 3');
      for (const c of contacts) {
        await conn.execute(
          'INSERT IGNORE INTO contact_group_members (tenant_id, group_id, contact_id) VALUES (1, ?, ?)',
          [groupId, c.id]
        );
      }
    }
    console.log('✓ Seeded 3 sample contact groups with members');
  }

  // 6. Ensure seeded agent user (if present) is mapped to 'Sales Exec'
  const [salesExecRole] = await conn.query("SELECT id FROM roles WHERE name = 'Sales Exec' LIMIT 1");
  if (salesExecRole.length > 0) {
    const roleId = salesExecRole[0].id;
    const [agentUsers] = await conn.query("SELECT id FROM users WHERE email = 'agent@abctech.com' LIMIT 1");
    if (agentUsers.length > 0) {
      const agentId = agentUsers[0].id;
      await conn.execute("UPDATE users SET role = 'Sales Exec', role_id = ? WHERE id = ?", [roleId, agentId]);
      await conn.execute('INSERT IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)', [agentId, roleId]);
      console.log(`✓ User #${agentId} (agent@abctech.com) mapped to 'Sales Exec' role`);
    }
  }

  await conn.end();
  console.log('--- Migration completed successfully! ---');
}

migrate().catch((err) => {
  console.error(err);
  process.exit(1);
});
