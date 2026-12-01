const mysql = require('mysql2/promise');

const BASE_URL = 'http://127.0.0.1:3000/api';

async function apiReq(method, path, token, body) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {}
  return { status: res.status, data };
}

async function login(email, password = 'password123') {
  const res = await apiReq('POST', '/auth/login', null, { email, password });
  if (res.status !== 200 || !res.data?.token) {
    throw new Error(`Login failed for ${email}: HTTP ${res.status} ${JSON.stringify(res.data)}`);
  }
  return res.data.token;
}

async function main() {
  const conn = await mysql.createConnection({
    host: '127.0.0.1',
    port: 3306,
    user: 'root',
    password: '',
    database: 'inerakt_saas',
  });

  let passed = 0;
  let failed = 0;
  const createdContactIds = [];
  const createdTemplateIds = [];

  function assert(condition, label, extra) {
    if (condition) {
      console.log(`[PASS] ${label}`);
      passed++;
    } else {
      console.error(`[FAIL] ${label}${extra ? ` -> ${extra}` : ''}`);
      failed++;
    }
  }

  try {
    const adminToken = await login('admin@abctech.com');
    const opsToken = await login('ops@abctech.com');
    const salesLmToken = await login('saleslm@abctech.com');
    const salesToken = await login('agent@abctech.com');
    const purchaseLmToken = await login('purchaselm@abctech.com');
    const purchaseToken = await login('purchase@abctech.com');

    // 1. Verify 3 Departments & /auth/me department_scope
    const adminMe = await apiReq('GET', '/auth/me', adminToken);
    const opsMe = await apiReq('GET', '/auth/me', opsToken);
    const salesMe = await apiReq('GET', '/auth/me', salesToken);
    const purchaseMe = await apiReq('GET', '/auth/me', purchaseToken);

    assert(adminMe.data?.user?.department_scope === 'admin', 'Admin /auth/me department_scope is admin');
    assert(opsMe.data?.user?.department_scope === 'admin', 'Operations Head /auth/me department_scope is admin');
    assert(salesMe.data?.user?.department_scope === 'sales', 'Sales Exec /auth/me department_scope is sales');
    assert(purchaseMe.data?.user?.department_scope === 'purchase', 'Purchase Exec /auth/me department_scope is purchase');

    const adminTeams = await apiReq('GET', '/teams', adminToken);
    const teamNames = (adminTeams.data || []).map((t) => t.name);
    assert(
      teamNames.includes('Sales') && teamNames.includes('Purchase') && teamNames.includes('Admin'),
      'Admin sees Sales, Purchase, and Admin departments',
      JSON.stringify(teamNames)
    );

    // 2. Contacts Scoping & Allotment
    const adminContactsRes = await apiReq('GET', '/contacts', adminToken);
    const salesContactsRes = await apiReq('GET', '/contacts', salesToken);
    const purchaseContactsRes = await apiReq('GET', '/contacts', purchaseToken);

    const adminCount = (adminContactsRes.data?.data || []).length;
    const salesContacts = salesContactsRes.data?.data || [];
    const purchaseContacts = purchaseContactsRes.data?.data || [];

    assert(adminCount >= 7, `Admin sees all workspace contacts (got ${adminCount})`);
    assert(
      salesContacts.length < adminCount && salesContacts.every((c) => c.owner_id === 3 || c.created_by === 3 || c.id === 10),
      `Sales Exec sees only created/allotted contacts (got ${salesContacts.length} vs admin ${adminCount})`
    );
    assert(
      purchaseContacts.length < adminCount && purchaseContacts.every((c) => c.id === 2 || c.owner_id === 11 || c.created_by === 11),
      `Purchase Exec sees only created/allotted contacts (got ${purchaseContacts.length} vs admin ${adminCount})`
    );

    // Create temp contact as Sales Exec
    const tempPhone1 = `+9191${Math.floor(10000000 + Math.random() * 89999999)}`;
    const createSalesContact = await apiReq('POST', '/contacts', salesToken, {
      name: 'Temp Sales Lead',
      phone: tempPhone1,
      company: 'Sales Test Corp',
    });
    assert(createSalesContact.status === 201, 'Sales Exec can create a contact', JSON.stringify(createSalesContact.data));
    const salesContactId = createSalesContact.data?.data?.id;
    if (salesContactId) {
      createdContactIds.push(salesContactId);
      const getByPurchase = await apiReq('GET', `/contacts/${salesContactId}`, purchaseToken);
      assert(getByPurchase.status === 403, 'Purchase Exec cannot view Sales-created contact (403)');

      const putByPurchase = await apiReq('PUT', `/contacts/${salesContactId}`, purchaseToken, { name: 'Hacked' });
      assert(putByPurchase.status === 403, 'Purchase Exec cannot update Sales-created contact (403)');

      const optByPurchase = await apiReq('PUT', `/contacts/${salesContactId}/opt-status`, purchaseToken, {
        opt_in_status: 'opted_out',
      });
      assert(optByPurchase.status === 403, 'Purchase Exec cannot toggle opt-status on hidden contact (403)');

      const initByPurchase = await apiReq('POST', '/conversations/initiate', purchaseToken, {
        contact_id: salesContactId,
      });
      assert(initByPurchase.status === 403, 'Purchase Exec cannot initiate chat with hidden contact (403)');
    }

    // Create temp contact as Admin and allot to Purchase Exec (id=11)
    const tempPhone2 = `+9192${Math.floor(10000000 + Math.random() * 89999999)}`;
    const createAdminContact = await apiReq('POST', '/contacts', adminToken, {
      name: 'Temp Allotted Vendor',
      phone: tempPhone2,
    });
    const adminContactId = createAdminContact.data?.data?.id;
    if (adminContactId) {
      createdContactIds.push(adminContactId);
      const beforeAllotPurchase = await apiReq('GET', `/contacts/${adminContactId}`, purchaseToken);
      assert(beforeAllotPurchase.status === 403, 'Purchase Exec cannot see unallotted Admin contact before allotment (403)');

      const allotRes = await apiReq('PUT', `/contacts/${adminContactId}`, adminToken, {
        owner_id: purchaseMe.data.user.id,
      });
      assert(allotRes.status === 200, 'Admin can allot contact to Purchase Exec');

      const afterAllotPurchase = await apiReq('GET', `/contacts/${adminContactId}`, purchaseToken);
      assert(afterAllotPurchase.status === 200, 'Purchase Exec can view contact after allotment');

      const afterAllotSales = await apiReq('GET', `/contacts/${adminContactId}`, salesToken);
      assert(afterAllotSales.status === 403, 'Sales Exec still cannot view Purchase-allotted contact (403)');

      const optListPurchase = await apiReq('GET', '/contacts/opt-status', purchaseToken);
      assert(
        (optListPurchase.data?.data || []).some((c) => c.id === adminContactId),
        'Purchase Opt-In/Out list includes allotted contact'
      );
      assert(
        !(optListPurchase.data?.data || []).some((c) => c.id === salesContactId),
        'Purchase Opt-In/Out list excludes Sales contact'
      );
    }

    // 3. Templates Visibility & Usage
    const adminTpls = await apiReq('GET', '/templates', adminToken);
    const salesTplsBefore = await apiReq('GET', '/templates', salesToken);
    const purchaseTplsBefore = await apiReq('GET', '/templates', purchaseToken);

    assert((adminTpls.data || []).length >= 5, `Admin sees all workspace templates (got ${(adminTpls.data || []).length})`);
    assert((salesTplsBefore.data || []).length === 0, 'Sales Exec does not see workspace/Admin templates');
    assert((purchaseTplsBefore.data || []).length === 0, 'Purchase Exec does not see workspace/Admin templates');

    const tplName = `sales_tpl_${Date.now()}`;
    const createTplRes = await apiReq('POST', '/templates', salesToken, {
      name: tplName,
      category: 'utility',
      language: 'en_US',
      body: 'Hello {{1}}, quote ready.',
      submit_to_meta: false,
    });
    assert(createTplRes.status === 201, 'Sales Exec can create their own template', JSON.stringify(createTplRes.data));
    const salesTplId = createTplRes.data?.data?.id;
    if (salesTplId) {
      createdTemplateIds.push(salesTplId);
      const salesTplsAfter = await apiReq('GET', '/templates', salesToken);
      assert(
        (salesTplsAfter.data || []).length === 1 && salesTplsAfter.data[0].id === salesTplId,
        'Sales Exec sees only their own created template'
      );

      const purchaseGetTpl = await apiReq('GET', `/templates/${salesTplId}`, purchaseToken);
      assert(purchaseGetTpl.status === 403, 'Purchase Exec cannot view Sales template (403)');

      const purchaseEditTpl = await apiReq('PUT', `/templates/${salesTplId}`, purchaseToken, {
        name: tplName,
        category: 'utility',
        language: 'en_US',
        body: 'Tampered',
      });
      assert(purchaseEditTpl.status === 403, 'Purchase Exec cannot edit Sales template (403)');

      const purchaseUseSalesTplCamp = await apiReq('POST', '/campaigns', purchaseToken, {
        name: 'Blocked Camp',
        template_id: salesTplId,
        target_type: 'all',
        send_now: false,
      });
      assert(purchaseUseSalesTplCamp.status === 403, 'Purchase Exec cannot use Sales template in campaigns (403)');

      // Purchase Exec cannot use Admin's template in campaigns or inbox messages
      const adminTplId = adminTpls.data?.[0]?.id;
      if (adminTplId) {
        const purchaseUseAdminTplCamp = await apiReq('POST', '/campaigns', purchaseToken, {
          name: 'Blocked Admin Camp',
          template_id: adminTplId,
          target_type: 'all',
          send_now: false,
        });
        assert(purchaseUseAdminTplCamp.status === 403, 'Purchase Exec cannot use Admin template in campaigns (403)');
      }

      const sendOtherTplMsg = await apiReq('POST', '/conversations/7/messages', purchaseToken, {
        message_type: 'template',
        message: 'Hello test',
        metadata: { template_name: 'order_status_update', template_language: 'en_US' },
      });
      assert(sendOtherTplMsg.status === 403, 'Purchase Exec cannot send Admin template in inbox (403)');

      const salesBulkSync = await apiReq('POST', '/templates/sync', salesToken);
      assert(salesBulkSync.status === 403, 'Sales Exec cannot run bulk Meta WABA sync (403)');
    }

    // 4. Team Tab Scoping & Read-Only Enforcement
    const salesTeamRes = await apiReq('GET', '/team', salesToken);
    const salesLmTeamRes = await apiReq('GET', '/team', salesLmToken);
    const purchaseTeamRes = await apiReq('GET', '/team', purchaseToken);
    const purchaseLmTeamRes = await apiReq('GET', '/team', purchaseLmToken);

    assert(
      (salesTeamRes.data?.teams || []).length === 1 && salesTeamRes.data.teams[0].name === 'Sales',
      'Sales Exec sees only Sales department in /api/team'
    );
    assert(
      (salesTeamRes.data?.users || []).every((u) => u.team?.name === 'Sales'),
      'Sales Exec sees only Sales members in /api/team'
    );
    assert(
      (salesLmTeamRes.data?.users || []).every((u) => u.team?.name === 'Sales'),
      'Sales LM sees only Sales members in /api/team'
    );
    assert(
      (purchaseTeamRes.data?.teams || []).length === 1 && purchaseTeamRes.data.teams[0].name === 'Purchase',
      'Purchase Exec sees only Purchase department in /api/team'
    );
    assert(
      (purchaseTeamRes.data?.users || []).every((u) => u.team?.name === 'Purchase'),
      'Purchase Exec sees only Purchase members in /api/team'
    );
    assert(
      (purchaseLmTeamRes.data?.users || []).every((u) => u.team?.name === 'Purchase'),
      'Purchase LM sees only Purchase members in /api/team'
    );

    const salesAddMember = await apiReq('POST', '/team', salesLmToken, {
      name: 'Unauthorized',
      email: 'unauth@abctech.com',
      password: 'password123',
    });
    assert(salesAddMember.status === 403, 'Sales LM cannot add team member (403)');

    const purchaseEditMember = await apiReq('PUT', '/team/11', purchaseLmToken, { name: 'Changed' });
    assert(purchaseEditMember.status === 403, 'Purchase LM cannot edit team member (403)');

    const salesCreateTeam = await apiReq('POST', '/teams', salesToken, { name: 'Rogue' });
    assert(salesCreateTeam.status === 403, 'Sales Exec cannot create department/team (403)');

    const purchaseRemoveTeamMember = await apiReq('DELETE', '/teams/2/members/11', purchaseLmToken);
    assert(purchaseRemoveTeamMember.status === 403, 'Purchase LM cannot remove member from team (403)');

    // 5. Settings & Roles Restriction (Only Profile Allowed for Sales/Purchase)
    for (const [label, tok] of [
      ['Sales Exec', salesToken],
      ['Sales LM', salesLmToken],
      ['Purchase Exec', purchaseToken],
      ['Purchase LM', purchaseLmToken],
    ]) {
      const sGet = await apiReq('GET', '/tenant/settings', tok);
      const sPut = await apiReq('PUT', '/tenant/settings', tok, { name: 'Hack', currency: 'INR', timezone: 'Asia/Kolkata' });
      const waGet = await apiReq('GET', '/whatsapp/account', tok);
      const crmGet = await apiReq('GET', '/integrations/crm', tok);
      const rolesGet = await apiReq('GET', '/roles', tok);
      assert(
        sGet.status === 403 && sPut.status === 403 && waGet.status === 403 && crmGet.status === 403 && rolesGet.status === 403,
        `${label} blocked from admin Settings & Roles APIs (all 403)`,
        `statuses: ${sGet.status},${sPut.status},${waGet.status},${crmGet.status},${rolesGet.status}`
      );
    }

    // Verify Admin still accesses /tenant/settings & /roles
    const adminSettings = await apiReq('GET', '/tenant/settings', adminToken);
    const adminRoles = await apiReq('GET', '/roles', adminToken);
    assert(adminSettings.status === 200, 'Admin can access /tenant/settings');
    assert(adminRoles.status === 200, 'Admin can access /roles');
  } finally {
    if (createdContactIds.length > 0) {
      await conn.execute(
        `DELETE FROM contact_tags WHERE contact_id IN (${createdContactIds.map(() => '?').join(',')})`,
        createdContactIds
      );
      await conn.execute(
        `DELETE FROM contacts WHERE id IN (${createdContactIds.map(() => '?').join(',')})`,
        createdContactIds
      );
    }
    if (createdTemplateIds.length > 0) {
      await conn.execute(
        `DELETE FROM templates WHERE id IN (${createdTemplateIds.map(() => '?').join(',')})`,
        createdTemplateIds
      );
    }
    await conn.end();
  }

  console.log(`\nSUMMARY: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Test suite error:', err);
  process.exit(1);
});
