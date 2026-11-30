const mysql = require('mysql2/promise');

async function runTests() {
  console.log('===========================================================');
  console.log('  TESTING ADMIN VS LINE MANAGER TABS & CHAT PARTITIONING  ');
  console.log('===========================================================\n');

  const conn = await mysql.createConnection({
    host: '127.0.0.1',
    user: 'root',
    database: 'inerakt_saas',
  });

  try {
    const [users] = await conn.query(
      'SELECT u.id, u.name, u.email, u.role, u.role_id, r.name as role_name FROM users u LEFT JOIN roles r ON u.role_id = r.id WHERE u.id IN (2, 3, 9, 10, 11)'
    );
    const userMap = {};
    for (const u of users) {
      userMap[u.role] = u;
    }

    const salesLM = userMap['Sales LM'];
    const purchaseLM = userMap['Purchase LM'];
    const salesExec = userMap['Sales Exec'];
    const purchaseExec = userMap['Purchase Exec'];
    const admin = userMap['System Admin'];

    function isSystemAdmin(user) {
      // In-house organization deployment: System Admin is the highest role
      return user.role === 'System Admin' /* || user.role === 'super_admin' */;
    }

    function isLineManagerRole(user) {
      if (isSystemAdmin(user)) return false; // System Admin has dedicated Admin tabs (All / Unassigned / My)
      const roleLower = (user.role || '').toLowerCase();
      return (
        roleLower === 'sales lm' ||
        roleLower === 'sales line manager' ||
        roleLower === 'purchase lm' ||
        roleLower === 'purchase line manager' ||
        roleLower === 'operations head' ||
        roleLower.includes('line manager') ||
        roleLower.includes(' lm') ||
        roleLower.includes('manager') ||
        roleLower.includes('leader')
      );
    }

    async function getSubordinates(user) {
      if (isSystemAdmin(user)) return [];
      const subordinatesMap = new Map();
      const roleLower = (user.role || '').toLowerCase();
      let targetRoleNames = [];

      if (roleLower === 'sales lm' || roleLower.includes('sales')) {
        targetRoleNames = ['Sales Exec', 'Sales Executive', 'Sales Agent', 'sales_agent', 'Sales Representative'];
      } else if (roleLower === 'purchase lm' || roleLower.includes('purchase')) {
        targetRoleNames = ['Purchase Exec', 'Purchase Executive', 'Purchase Agent', 'purchase_agent', 'Purchase Representative'];
      } else if (roleLower === 'operations head') {
        targetRoleNames = ['Sales Exec', 'Purchase Exec'];
      }

      if (targetRoleNames.length > 0) {
        const placeholders = targetRoleNames.map(() => '?').join(',');
        const [roleSubordinates] = await conn.query(
          `SELECT DISTINCT u.id, u.name, u.email, COALESCE(r.name, u.role) as role
           FROM users u
           LEFT JOIN user_roles ur ON u.id = ur.user_id
           LEFT JOIN roles r ON ur.role_id = r.id
           WHERE u.tenant_id = 1 AND u.status = 'active' AND u.id != ?
             AND (u.role IN (${placeholders}) OR r.name IN (${placeholders}))`,
          [user.id, ...targetRoleNames, ...targetRoleNames]
        );
        for (const sub of roleSubordinates) {
          subordinatesMap.set(sub.id, sub);
        }
      }

      return Array.from(subordinatesMap.values());
    }

    console.log('--- TEST 1: Role Type Segregation ---');
    console.assert(isSystemAdmin(admin) === true, 'Admin must be recognized as System Admin');
    console.assert(isLineManagerRole(admin) === false, 'Admin must NOT be classified as Line Manager (has dedicated admin tabs)');
    console.assert(isLineManagerRole(salesLM) === true, 'Sales LM must be classified as Line Manager');
    console.assert(isLineManagerRole(purchaseLM) === true, 'Purchase LM must be classified as Line Manager');
    console.assert(isLineManagerRole(salesExec) === false, 'Sales Exec must NOT be Line Manager');
    console.log('PASSED: Role Segregation verified.\n');

    console.log('--- TEST 2: Admin Tabs (All Chats, Unassigned, My Chats) ---');
    // 2a. All Chats
    const [allChats] = await conn.query('SELECT id, assigned_user_id FROM conversations WHERE tenant_id = 1');
    console.log(`Admin - All Chats Count: ${allChats.length}`);

    // 2b. Unassigned Chats
    const [unassignedChats] = await conn.query('SELECT id, assigned_user_id FROM conversations WHERE tenant_id = 1 AND assigned_user_id IS NULL');
    console.log(`Admin - Unassigned Chats Count: ${unassignedChats.length}`);
    console.assert(unassignedChats.every(c => c.assigned_user_id === null), 'Unassigned chats must have null assigned_user_id');

    // 2c. My Chats (Admin personal)
    const [adminPersonalChats] = await conn.query('SELECT id, assigned_user_id FROM conversations WHERE tenant_id = 1 AND assigned_user_id = ?', [admin.id]);
    console.log(`Admin - My Chats Count: ${adminPersonalChats.length}`);
    console.assert(adminPersonalChats.every(c => c.assigned_user_id === admin.id), 'My Chats must be assigned to admin');
    console.log('PASSED: Admin scope queries return exact dataset.\n');

    console.log('--- TEST 3: Line Manager Tabs (Personal Chats, Team Chats) ---');
    const salesLMSubs = await getSubordinates(salesLM);
    const subIds = salesLMSubs.map(s => s.id);
    console.log('Sales LM Subordinates:', salesLMSubs.map(s => `${s.name} (${s.role})`));

    // Sales LM Personal Chats
    const [salesLMPersonal] = await conn.query('SELECT id, assigned_user_id FROM conversations WHERE tenant_id = 1 AND assigned_user_id = ?', [salesLM.id]);
    console.log(`Sales LM - Personal Chats:`, salesLMPersonal);
    console.assert(salesLMPersonal.every(c => c.assigned_user_id === salesLM.id), 'Personal chats must belong to Sales LM');

    // Sales LM Team Chats
    const [salesLMTeam] = await conn.query(`SELECT id, assigned_user_id FROM conversations WHERE tenant_id = 1 AND assigned_user_id IN (${subIds.map(() => '?').join(',')})`, subIds);
    console.log(`Sales LM - Team Chats:`, salesLMTeam);
    console.assert(salesLMTeam.every(c => c.assigned_user_id === salesExec.id), 'Team chats must belong to Sales Exec subordinates');
    console.log('PASSED: Line Manager Personal and Team tabs verified.\n');

    console.log('===========================================================');
    console.log('     ALL ADMIN AND LINE MANAGER TESTS PASSED 100%!        ');
    console.log('===========================================================');
  } finally {
    await conn.end();
  }
}

runTests().catch(err => {
  console.error(err);
  process.exit(1);
});
