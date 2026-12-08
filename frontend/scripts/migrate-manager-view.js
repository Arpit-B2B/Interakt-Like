const { createDbConnection } = require('./_db');

const MANAGER_PERMISSIONS = [
  'manage_campaigns',
  'manage_groups',
  'manage_team',
  'assign_chats',
];

/**
 * Migration: Grant team-scoped manager permissions to Line Manager roles (Sales LM, Purchase LM)
 * so every manager can manage their own team's campaigns, contact groups, team members, and chats.
 * System settings, role definitions, bulk contact import, and contact deletion remain Admin-only.
 */
async function migrate() {
  const conn = await createDbConnection();

  try {
    console.log('Running manager-view permissions migration...');

    const [permRows] = await conn.query(
      `SELECT id, name FROM permissions WHERE name IN (${MANAGER_PERMISSIONS.map(() => '?').join(',')})`,
      MANAGER_PERMISSIONS
    );
    if (permRows.length === 0) {
      console.log('No manager permissions found in permissions table; skipping.');
      return;
    }

    const [lmRoles] = await conn.query(
      `SELECT id, name FROM roles
       WHERE LOWER(TRIM(name)) IN ('sales lm', 'purchase lm', 'sales line manager', 'purchase line manager')
          OR LOWER(name) LIKE '%line manager%'
          OR LOWER(name) LIKE '% lm'`
    );

    for (const role of lmRoles) {
      for (const perm of permRows) {
        await conn.execute(
          'INSERT IGNORE INTO role_has_permissions (role_id, permission_id) VALUES (?, ?)',
          [role.id, perm.id]
        );
      }
      console.log(`+ Granted manager permissions to role "${role.name}" (id ${role.id})`);
    }

    console.log('Migration migrate-manager-view completed successfully.');
  } finally {
    await conn.end();
  }
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
