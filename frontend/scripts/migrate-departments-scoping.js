const mysql = require('mysql2/promise');

/**
 * Migration:
 * 1. Add created_by columns to contacts, templates, and campaigns tables.
 * 2. Ensure three core departments (Sales, Purchase, Admin) exist for every tenant.
 * 3. Assign existing users to their matching department when team_id is unset.
 * 4. Ensure Sales & Purchase roles can create/send their own templates and have no admin/team edit privileges.
 */
async function migrate() {
  const conn = await mysql.createConnection({
    host: '127.0.0.1',
    port: 3306,
    user: 'root',
    password: '',
    database: 'inerakt_saas',
  });

  try {
    console.log('Running departments & scoping migration...');

    async function ensureCreatedByColumn(tableName, afterColumn, indexName) {
      const [cols] = await conn.query(`DESCRIBE \`${tableName}\``);
      const hasCol = cols.some((c) => c.Field === 'created_by');
      if (!hasCol) {
        await conn.execute(
          `ALTER TABLE \`${tableName}\` ADD COLUMN created_by BIGINT UNSIGNED NULL AFTER \`${afterColumn}\``
        );
        console.log(`+ Added created_by column to ${tableName}`);
      }
      const [indexes] = await conn.query(
        `SHOW INDEX FROM \`${tableName}\` WHERE Key_name = ?`,
        [indexName]
      );
      if (indexes.length === 0) {
        await conn.execute(
          `ALTER TABLE \`${tableName}\` ADD INDEX \`${indexName}\` (tenant_id, created_by)`
        );
        console.log(`+ Added index ${indexName} on ${tableName}`);
      }
    }

    await ensureCreatedByColumn('contacts', 'owner_id', 'idx_contacts_tenant_created_by');
    await ensureCreatedByColumn('templates', 'tenant_id', 'idx_templates_tenant_created_by');
    await ensureCreatedByColumn('campaigns', 'tenant_id', 'idx_campaigns_tenant_created_by');

    // Backfill contacts.created_by from existing owner_id where missing
    await conn.execute(
      'UPDATE contacts SET created_by = owner_id WHERE created_by IS NULL AND owner_id IS NOT NULL'
    );
    console.log('+ Backfilled contacts.created_by from owner_id');

    const [tenants] = await conn.query('SELECT id FROM tenants');
    const tenantIds = tenants.length > 0 ? tenants.map((t) => t.id) : [1];

    const deptDefs = [
      {
        name: 'Sales',
        description: 'Sales department managing customer leads, inquiries, deals, and outbound sales conversations.',
      },
      {
        name: 'Purchase',
        description: 'Purchase department managing vendors, suppliers, procurement orders, and partner communications.',
      },
      {
        name: 'Admin',
        description: 'Administration department overseeing workspace settings, governance, teams, and cross-team operations.',
      },
    ];

    for (const tenantId of tenantIds) {
      const [tenantUsers] = await conn.query(
        'SELECT id, name, role, team_id, status FROM users WHERE tenant_id = ? ORDER BY id ASC',
        [tenantId]
      );

      const findLeader = (predicate) =>
        tenantUsers.find((u) => u.status === 'active' && predicate(u))?.id || null;

      const leaderByDept = {
        Sales: findLeader((u) => {
          const r = (u.role || '').toLowerCase();
          return r.includes('sales') && (r.includes('lm') || r.includes('manager'));
        }),
        Purchase: findLeader((u) => {
          const r = (u.role || '').toLowerCase();
          return r.includes('purchase') && (r.includes('lm') || r.includes('manager'));
        }),
        Admin: findLeader((u) => u.role === 'System Admin'),
      };

      const deptIdByName = {};

      for (const def of deptDefs) {
        const [existing] = await conn.query(
          'SELECT id, leader_id FROM teams WHERE tenant_id = ? AND LOWER(name) = LOWER(?) LIMIT 1',
          [tenantId, def.name]
        );

        let teamId;
        if (existing.length > 0) {
          teamId = existing[0].id;
          if (!existing[0].leader_id && leaderByDept[def.name]) {
            await conn.execute('UPDATE teams SET leader_id = ?, updated_at = NOW() WHERE id = ?', [
              leaderByDept[def.name],
              teamId,
            ]);
          }
        } else {
          const [res] = await conn.execute(
            `INSERT INTO teams (tenant_id, name, description, leader_id, created_at, updated_at)
             VALUES (?, ?, ?, ?, NOW(), NOW())`,
            [tenantId, def.name, def.description, leaderByDept[def.name]]
          );
          teamId = res.insertId;
        }
        deptIdByName[def.name] = teamId;
      }

      for (const u of tenantUsers) {
        if (u.team_id) continue;
        const r = (u.role || '').toLowerCase();
        let targetDept = 'Admin';
        if (r.includes('sales')) {
          targetDept = 'Sales';
        } else if (r.includes('purchase')) {
          targetDept = 'Purchase';
        }
        await conn.execute('UPDATE users SET team_id = ?, updated_at = NOW() WHERE id = ?', [
          deptIdByName[targetDept],
          u.id,
        ]);
      }

      console.log(`+ Ensured departments Sales (${deptIdByName.Sales}), Purchase (${deptIdByName.Purchase}), Admin (${deptIdByName.Admin}) for tenant ${tenantId}`);
    }

    // Ensure Sales Exec & Purchase Exec have send_templates permission so they can create/use own templates
    const [sendTplPerm] = await conn.query(
      "SELECT id FROM permissions WHERE name = 'send_templates' LIMIT 1"
    );
    if (sendTplPerm.length > 0) {
      const permId = sendTplPerm[0].id;
      const [execRoles] = await conn.query(
        "SELECT id, name FROM roles WHERE name IN ('Sales Exec', 'Purchase Exec')"
      );
      for (const roleRow of execRoles) {
        await conn.execute(
          'INSERT IGNORE INTO role_has_permissions (role_id, permission_id) VALUES (?, ?)',
          [roleRow.id, permId]
        );
      }
      console.log('+ Granted send_templates permission to Sales Exec & Purchase Exec roles');
    }

    // Ensure Sales/Purchase roles never hold manage_team, manage_settings, or manage_roles
    const [adminPermRows] = await conn.query(
      "SELECT id FROM permissions WHERE name IN ('manage_team', 'manage_settings', 'manage_roles')"
    );
    if (adminPermRows.length > 0) {
      const adminPermIds = adminPermRows.map((p) => p.id);
      const [deptRoles] = await conn.query(
        "SELECT id FROM roles WHERE LOWER(name) LIKE '%sales%' OR LOWER(name) LIKE '%purchase%'"
      );
      for (const r of deptRoles) {
        await conn.execute(
          `DELETE FROM role_has_permissions WHERE role_id = ? AND permission_id IN (${adminPermIds.map(() => '?').join(',')})`,
          [r.id, ...adminPermIds]
        );
      }
      console.log('+ Verified Sales/Purchase roles do not hold admin/team/settings permissions');
    }

    console.log('Migration completed successfully.');
  } finally {
    await conn.end();
  }
}

migrate().catch((err) => {
  console.error('Migration error:', err);
  process.exit(1);
});
