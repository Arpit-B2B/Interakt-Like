const { createDbConnection } = require('./_db');

const MANAGER_EXEMPT_ROLES = new Set([
  'system admin',
  'operations head',
  'super admin',
  'tenant_admin',
  'super_admin',
]);

function isManagerExemptRole(roleName) {
  return MANAGER_EXEMPT_ROLES.has(String(roleName || '').trim().toLowerCase());
}

async function migrate() {
  const connection = await createDbConnection();

  try {
    console.log('Checking users.manager_id column...');
    const [cols] = await connection.query("SHOW COLUMNS FROM users LIKE 'manager_id'");
    if (cols.length === 0) {
      await connection.query(
        'ALTER TABLE users ADD COLUMN manager_id BIGINT(20) UNSIGNED NULL AFTER team_id'
      );
      console.log('Added manager_id column to users table.');
    } else {
      console.log('users.manager_id column already exists.');
    }

    const [idx] = await connection.query(
      "SHOW INDEX FROM users WHERE Key_name = 'users_manager_id_foreign'"
    );
    if (idx.length === 0) {
      await connection.query(
        'ALTER TABLE users ADD KEY users_manager_id_foreign (manager_id)'
      );
      console.log('Added users_manager_id_foreign index.');
    }

    const [constraints] = await connection.query(
      `SELECT CONSTRAINT_NAME
       FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'users'
         AND CONSTRAINT_NAME = 'users_manager_id_foreign'
         AND CONSTRAINT_TYPE = 'FOREIGN KEY'`
    );
    if (constraints.length === 0) {
      await connection.query(
        `ALTER TABLE users
         ADD CONSTRAINT users_manager_id_foreign
         FOREIGN KEY (manager_id) REFERENCES users (id) ON DELETE SET NULL`
      );
      console.log('Added users_manager_id_foreign constraint.');
    }

    // Enforce NULL manager_id for System Admin & Operations Head
    await connection.query(
      `UPDATE users
       SET manager_id = NULL
       WHERE LOWER(TRIM(role)) IN ('system admin', 'operations head', 'super admin', 'tenant_admin', 'super_admin')`
    );

    // Backfill manager_id for existing non-exempt users where manager_id IS NULL
    const [tenants] = await connection.query(
      'SELECT DISTINCT tenant_id FROM users WHERE tenant_id IS NOT NULL'
    );

    for (const { tenant_id: tenantId } of tenants) {
      const [tenantUsers] = await connection.query(
        `SELECT u.id, u.role, u.team_id, u.manager_id, u.status, tm.leader_id
         FROM users u
         LEFT JOIN teams tm ON tm.id = u.team_id AND tm.tenant_id = u.tenant_id
         WHERE u.tenant_id = ?
         ORDER BY u.id ASC`,
        [tenantId]
      );

      const opsHead = tenantUsers.find(
        (u) => String(u.role || '').trim().toLowerCase() === 'operations head' && u.status === 'active'
      );
      const sysAdmin = tenantUsers.find(
        (u) => String(u.role || '').trim().toLowerCase() === 'system admin' && u.status === 'active'
      );

      for (const member of tenantUsers) {
        if (isManagerExemptRole(member.role) || member.manager_id !== null) {
          continue;
        }

        let defaultManagerId = null;
        if (member.leader_id && Number(member.leader_id) !== Number(member.id)) {
          defaultManagerId = Number(member.leader_id);
        } else if (opsHead && Number(opsHead.id) !== Number(member.id)) {
          defaultManagerId = Number(opsHead.id);
        } else if (sysAdmin && Number(sysAdmin.id) !== Number(member.id)) {
          defaultManagerId = Number(sysAdmin.id);
        }

        if (defaultManagerId) {
          await connection.query(
            'UPDATE users SET manager_id = ? WHERE id = ? AND tenant_id = ?',
            [defaultManagerId, member.id, tenantId]
          );
        }
      }
    }

    console.log('Migration migrate-manager-id completed successfully.');
  } finally {
    await connection.end();
  }
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
