const { createDbConnection } = require('./_db');

async function migrate() {
  const conn = await createDbConnection();

  console.log('Connected to inerakt_saas for RBAC migration...');

  // 1. Create permissions table
  await conn.execute(`
    CREATE TABLE IF NOT EXISTS permissions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL UNIQUE,
      display_name VARCHAR(255) NOT NULL,
      category VARCHAR(255) NOT NULL,
      description TEXT NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);
  console.log('✓ permissions table verified/created');

  // 2. Create roles table
  await conn.execute(`
    CREATE TABLE IF NOT EXISTS roles (
      id INT AUTO_INCREMENT PRIMARY KEY,
      tenant_id BIGINT UNSIGNED NULL,
      name VARCHAR(255) NOT NULL,
      display_name VARCHAR(255) NOT NULL,
      description TEXT NULL,
      is_system TINYINT(1) DEFAULT 0,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY unique_tenant_role (tenant_id, name)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);
  console.log('✓ roles table verified/created');

  // 3. Create role_has_permissions pivot table
  await conn.execute(`
    CREATE TABLE IF NOT EXISTS role_has_permissions (
      role_id INT NOT NULL,
      permission_id INT NOT NULL,
      PRIMARY KEY (role_id, permission_id),
      KEY idx_permission (permission_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);
  console.log('✓ role_has_permissions table verified/created');

  // 4. Create user_roles pivot table
  await conn.execute(`
    CREATE TABLE IF NOT EXISTS user_roles (
      user_id BIGINT UNSIGNED NOT NULL,
      role_id INT NOT NULL,
      PRIMARY KEY (user_id, role_id),
      KEY idx_role (role_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);
  console.log('✓ user_roles table verified/created');

  // 5. Alter users table to allow custom role names and role_id
  const [cols] = await conn.query('DESCRIBE users');
  const hasRoleId = cols.some((c) => c.Field === 'role_id');
  if (!hasRoleId) {
    await conn.execute('ALTER TABLE users ADD COLUMN role_id INT NULL AFTER role');
    console.log('✓ Added role_id column to users table');
  }

  // Modify role column to VARCHAR(255)
  await conn.execute("ALTER TABLE users MODIFY COLUMN role VARCHAR(255) NOT NULL DEFAULT 'Sales Exec'");
  console.log('✓ users.role column altered to VARCHAR(255)');

  // 6. Seed System Permissions
  const permissionsList = [
    {
      name: 'view_all_chats',
      display_name: 'View All Inbound Chats',
      category: 'Inbox & Messaging',
      description: 'Allows user to see all workspace conversations, even when not directly assigned or tagged.',
    },
    {
      name: 'manage_contacts',
      display_name: 'Create & Edit Contacts',
      category: 'CRM Contacts',
      description: 'Can add new contacts, edit customer phone/email, and manage tags.',
    },
    {
      name: 'delete_contacts',
      display_name: 'Delete Contacts',
      category: 'CRM Contacts',
      description: 'Can permanently delete customer contact records from workspace.',
    },
    {
      name: 'manage_deals',
      display_name: 'Manage Sales Deals & Pipelines',
      category: 'Sales Pipeline',
      description: 'Can create deals, move stages on the Kanban board, and close deals.',
    },
    {
      name: 'manage_team',
      display_name: 'Manage Team Members & Hierarchy',
      category: 'Team & Roles',
      description: 'Can invite new members, create departments/teams, and assign team leaders.',
    },
    {
      name: 'manage_settings',
      display_name: 'Workspace & WhatsApp Settings',
      category: 'Administration',
      description: 'Can update branding, business hours, and Meta WhatsApp Cloud API credentials.',
    },
    {
      name: 'send_templates',
      display_name: 'Send WhatsApp Templates',
      category: 'Inbox & Messaging',
      description: 'Can send approved Meta templates to re-open closed 24h conversation windows.',
    },
    {
      name: 'view_reports',
      display_name: 'View Reports & Intelligence',
      category: 'Analytics',
      description: 'Access to Revenue-at-Risk calculations, agent response analytics, and conversion KPIs.',
    },
    {
      name: 'manage_roles',
      display_name: 'Manage Roles & Permissions',
      category: 'Administration',
      description: 'Can create custom roles, edit role permissions, and assign roles to users.',
    },
  ];

  for (const p of permissionsList) {
    await conn.execute(
      `INSERT INTO permissions (name, display_name, category, description)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE display_name = VALUES(display_name), category = VALUES(category), description = VALUES(description)`,
      [p.name, p.display_name, p.category, p.description]
    );
  }
  console.log(`✓ Seeded ${permissionsList.length} system permissions`);

  // 7. Get tenants
  const [tenants] = await conn.query('SELECT id FROM tenants');
  const tenantIds = tenants.map((t) => t.id);
  if (tenantIds.length === 0) tenantIds.push(1);

  // 8. Seed the Six Initial Roles
  const initialRoles = [
    {
      name: 'System Admin',
      display_name: 'System Admin',
      description: 'Full administrative access across workspace, users, roles, and WhatsApp configuration.',
      is_system: 1,
      default_perms: [
        'view_all_chats',
        'manage_contacts',
        'delete_contacts',
        'manage_deals',
        'manage_team',
        'manage_settings',
        'send_templates',
        'view_reports',
        'manage_roles',
      ],
    },
    {
      name: 'Operations Head',
      display_name: 'Operations Head',
      description: 'Supervises overall customer operations, broadcast messaging, and cross-team delivery.',
      is_system: 0,
      default_perms: [
        'view_all_chats',
        'manage_contacts',
        'delete_contacts',
        'manage_deals',
        'manage_team',
        'manage_settings',
        'send_templates',
        'view_reports',
      ],
    },
    {
      name: 'Sales LM',
      display_name: 'Sales LM',
      description: 'Sales line manager overseeing team chats, deals down the line, and conversion performance.',
      is_system: 0,
      default_perms: ['view_all_chats', 'manage_contacts', 'manage_deals', 'send_templates', 'view_reports'],
    },
    {
      name: 'Purchase LM',
      display_name: 'Purchase LM',
      description: 'Purchase line manager supervising procurement conversations and supplier relationships.',
      is_system: 0,
      default_perms: ['view_all_chats', 'manage_contacts', 'send_templates', 'view_reports'],
    },
    {
      name: 'Sales Exec',
      display_name: 'Sales Exec',
      description: 'Frontline sales representative managing assigned leads, chats, and sales deals.',
      is_system: 0,
      default_perms: ['manage_contacts', 'manage_deals'],
    },
    {
      name: 'Purchase Exec',
      display_name: 'Purchase Exec',
      description: 'Procurement executive handling vendor communications and order contacts.',
      is_system: 0,
      default_perms: ['manage_contacts'],
    },
  ];

  // Map permissions to IDs
  const [allPermRows] = await conn.query('SELECT id, name FROM permissions');
  const permMap = {};
  for (const r of allPermRows) {
    permMap[r.name] = r.id;
  }

  for (const tenantId of tenantIds) {
    for (const r of initialRoles) {
      await conn.execute(
        `INSERT INTO roles (tenant_id, name, display_name, description, is_system)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE display_name = VALUES(display_name), description = VALUES(description), is_system = VALUES(is_system)`,
        [tenantId, r.name, r.display_name, r.description, r.is_system]
      );

      const [roleRow] = await conn.query(
        'SELECT id FROM roles WHERE tenant_id = ? AND name = ?',
        [tenantId, r.name]
      );
      const roleId = roleRow[0].id;

      // Seed permissions for role if none exist
      const [existingPerms] = await conn.query(
        'SELECT permission_id FROM role_has_permissions WHERE role_id = ?',
        [roleId]
      );

      if (existingPerms.length === 0) {
        for (const pName of r.default_perms) {
          const pId = permMap[pName];
          if (pId) {
            await conn.execute(
              'INSERT IGNORE INTO role_has_permissions (role_id, permission_id) VALUES (?, ?)',
              [roleId, pId]
            );
          }
        }
      }
    }
  }
  console.log('✓ Six initial roles seeded with default permissions for all tenants');

  // 9. Map seeded admin user (if present) to System Admin
  const [adminRole] = await conn.query("SELECT id FROM roles WHERE name = 'System Admin' LIMIT 1");
  if (adminRole.length > 0) {
    const adminRoleId = adminRole[0].id;
    const [adminUsers] = await conn.query("SELECT id FROM users WHERE email = 'admin@abctech.com' LIMIT 1");
    if (adminUsers.length > 0) {
      const adminId = adminUsers[0].id;
      await conn.execute("UPDATE users SET role = 'System Admin', role_id = ? WHERE id = ?", [adminRoleId, adminId]);
      await conn.execute('INSERT IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)', [adminId, adminRoleId]);
      console.log(`✓ Admin user #${adminId} (admin@abctech.com) mapped to System Admin role`);
    }
  }

  await conn.end();
  console.log('RBAC Migration completed successfully!');
}

migrate().catch((err) => {
  console.error(err);
  process.exit(1);
});
