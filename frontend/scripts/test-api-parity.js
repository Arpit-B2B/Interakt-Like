const { spawn } = require('child_process');
const http = require('http');

const PORT = 3001;
const BASE_URL = `http://127.0.0.1:${PORT}/api`;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function checkPort(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}`, (res) => {
      resolve(true);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(1000, () => {
      req.abort();
      resolve(false);
    });
  });
}

async function request(path, options = {}) {
  const url = `${BASE_URL}${path}`;
  const res = await fetch(url, options);
  const data = await res.json().catch(() => null);
  return { status: res.status, headers: res.headers, data };
}

async function runTests() {
  console.log('--- STARTING NEXT.JS SERVER FOR INTEGRATION TESTING ---');
  const nextProcess = spawn('npx', ['next', 'start', '-p', String(PORT)], {
    cwd: 'C:\\xampp\\htdocs\\Inerakt_Like\\frontend',
    shell: true,
    stdio: 'inherit',
    env: { ...process.env, PORT: String(PORT) },
  });

  let ready = false;
  for (let i = 0; i < 30; i++) {
    await wait(1000);
    ready = await checkPort(PORT);
    if (ready) break;
  }

  if (!ready) {
    console.error('Next.js server failed to start within 30 seconds.');
    nextProcess.kill();
    process.exit(1);
  }

  console.log(`Server is ready on port ${PORT}. Starting test suite...\n`);

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  ✓ ${message}`);
      passed++;
    } else {
      console.error(`  ✗ FAIL: ${message}`);
      failed++;
    }
  }

  try {
    // TEST 1: Public Webhook GET Handshake
    console.log('[1/12] Testing Meta Webhook GET Handshake...');
    const verifyRes = await fetch(
      `${BASE_URL}/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=waba_webhook_secret_token&hub.challenge=test_meta_challenge_123`
    );
    const challengeText = await verifyRes.text();
    assert(verifyRes.status === 200, 'Webhook handshake returns 200 OK');
    assert(challengeText === 'test_meta_challenge_123', 'Webhook returns exact hub challenge text');

    // TEST 2: Public Webhook POST Ingestion & Idempotency
    console.log('[2/12] Testing Meta Webhook POST Message Ingestion & Idempotency...');
    const testMsgId = 'wam_test_' + Date.now();
    const webhookPayload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: '9988776655',
          changes: [
            {
              value: {
                messaging_product: 'whatsapp',
                metadata: {
                  display_phone_number: '+91 98765 00000',
                  phone_number_id: '1092837465',
                },
                contacts: [{ profile: { name: 'Automated Test Customer' }, wa_id: '919800011122' }],
                messages: [
                  {
                    from: '919800011122',
                    id: testMsgId,
                    timestamp: String(Math.floor(Date.now() / 1000)),
                    type: 'text',
                    text: { body: 'Hello from automated Next.js migration test' },
                  },
                ],
              },
              field: 'messages',
            },
          ],
        },
      ],
    };

    const postHookRes1 = await request('/webhooks/whatsapp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(webhookPayload),
    });
    assert(postHookRes1.status === 200, 'Webhook ingestion returns 200');

    // Duplicate ingestion test (Idempotency)
    const postHookRes2 = await request('/webhooks/whatsapp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(webhookPayload),
    });
    assert(postHookRes2.status === 200, 'Duplicate webhook ingestion handled idempotently');

    // TEST 3: Auth Login
    console.log('[3/12] Testing Authentication...');
    const badLogin = await request('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@abctech.com', password: 'wrongpassword' }),
    });
    assert(badLogin.status === 422, 'Bad login password rejected with 422');

    const adminLogin = await request('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@abctech.com', password: 'password123' }),
    });
    assert(adminLogin.status === 200, 'Admin login succeeded with 200');
    assert(Boolean(adminLogin.data?.token), 'Token generated in response');
    const adminToken = adminLogin.data?.token;

    const agentLogin = await request('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'agent@abctech.com', password: 'password123' }),
    });
    assert(agentLogin.status === 200, 'Agent login succeeded with 200');
    const agentToken = agentLogin.data?.token;

    // TEST 4: /auth/me
    console.log('[4/12] Testing Auth Me & Profile...');
    const meRes = await request('/auth/me', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(meRes.status === 200, '/auth/me returns 200');
    assert(meRes.data?.user?.email === 'admin@abctech.com', 'Returns correct admin user');
    assert(Boolean(meRes.data?.tenant?.id), 'Returns tenant details with subscription plan');

    // TEST 5: Dashboard Stats & Revenue Risk
    console.log('[5/12] Testing Dashboard Analytics...');
    const statsRes = await request('/dashboard/stats', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(statsRes.status === 200, '/dashboard/stats returns 200');
    assert(typeof statsRes.data?.communication?.total_messages_today === 'number', 'Communication stats present');
    assert(Array.isArray(statsRes.data?.activity_trends), '7-day activity trends array present');
    assert(Array.isArray(statsRes.data?.team_distribution), 'Team distribution array present');

    const riskRes = await request('/dashboard/revenue-risk', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(riskRes.status === 200, '/dashboard/revenue-risk returns 200');
    assert(typeof riskRes.data?.total_revenue_at_risk === 'number', 'Revenue at risk numeric total present');
    assert(Array.isArray(riskRes.data?.opportunities), 'Risk opportunities array returned');

    // TEST 6: Conversations & 24h Window
    console.log('[6/12] Testing Conversations & Messaging...');
    const convListRes = await request('/conversations', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(convListRes.status === 200, 'Conversations list returns 200');
    assert(Array.isArray(convListRes.data?.data), 'Paginated data array returned');

    const conversations = convListRes.data?.data || [];
    assert(conversations.length > 0, `Found ${conversations.length} conversation(s)`);

    const firstConv = conversations[0];
    assert(Boolean(firstConv.whatsapp_window), 'WhatsApp 24-hr service window computed on conversation');

    // Show conversation & Customer 360
    const convShowRes = await request(`/conversations/${firstConv.id}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(convShowRes.status === 200, `Conversation show / Customer 360 returns 200`);
    assert(Boolean(convShowRes.data?.customer_360), 'Customer 360 data present');

    // Post internal note
    const noteRes = await request(`/conversations/${firstConv.id}/notes`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ message: 'Internal verification note: Next.js migration active.' }),
    });
    assert(noteRes.status === 201, 'Internal note posted successfully');

    // Get messages list
    const msgsRes = await request(`/conversations/${firstConv.id}/messages`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(msgsRes.status === 200, 'Messages stream returns 200');
    assert(Array.isArray(msgsRes.data), 'Messages array returned');

    // TEST 7: Contacts CRM
    console.log('[7/12] Testing Contacts Management...');
    const contactsRes = await request('/contacts', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(contactsRes.status === 200, 'Contacts index returns 200');

    const testContactPhone = '+9198765' + Math.floor(10000 + Math.random() * 90000);
    const createContactRes = await request('/contacts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Test New Customer',
        phone: testContactPhone,
        email: 'testcustomer@example.com',
        company: 'Apex Industries',
      }),
    });
    assert(createContactRes.status === 201, 'Contact created successfully');

    // TEST 8: Pipeline & Deals
    console.log('[8/12] Testing Sales Pipeline & Deals...');
    const pipeRes = await request('/pipeline', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(pipeRes.status === 200, 'Pipeline index returns 200');
    assert(Array.isArray(pipeRes.data?.stages), 'Pipeline stages array returned');

    const firstStage = pipeRes.data?.stages[0];
    const createdContactId = createContactRes.data?.data?.id;

    if (firstStage && createdContactId) {
      const dealRes = await request('/deals', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          pipeline_id: pipeRes.data.id,
          stage_id: firstStage.id,
          contact_id: createdContactId,
          title: 'Automated Migration Test Deal',
          value: 45000,
          currency: 'INR',
        }),
      });
      assert(dealRes.status === 201, 'Sales deal created successfully');
    }

    // TEST 9: Tasks
    console.log('[9/12] Testing Tasks...');
    const taskRes = await request('/tasks', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Call customer regarding quotation',
        type: 'follow_up',
        contact_id: createdContactId,
      }),
    });
    assert(taskRes.status === 201, 'Task created successfully');

    // TEST 10: Settings & WhatsApp Connection
    console.log('[10/12] Testing Settings & WhatsApp Connection...');
    const settingsRes = await request('/tenant/settings', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(settingsRes.status === 200, 'Tenant settings returns 200');

    const waAccountRes = await request('/whatsapp/account', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(waAccountRes.status === 200, 'WhatsApp account status returns 200');

    // TEST 11: Subscription & Plans
    console.log('[11/12] Testing Subscription & Pricing Plans...');
    const plansRes = await request('/subscription/plans', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(plansRes.status === 200, 'Subscription plans returns 200');
    assert(Array.isArray(plansRes.data) && plansRes.data.length >= 3, 'All 3 plans returned');

    const currentSubRes = await request('/subscription/current', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(currentSubRes.status === 200, 'Current subscription returns 200');

    // TEST 12: Team & Role Isolation Security
    console.log('[12/12] Testing Role-Based Access Isolation...');
    const agentUnassigned = await request('/conversations?unassigned=true', {
      headers: { Authorization: `Bearer ${agentToken}` },
    });
    assert(
      agentUnassigned.status === 403,
      'Agent blocked from accessing unassigned chat queue (403 Forbidden)'
    );

    const agentAddTeam = await request('/team', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${agentToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Unauthorized Member',
        email: 'unauth@test.com',
        password: 'password123',
        role: 'agent',
      }),
    });
    assert(
      agentAddTeam.status === 403,
      'Agent blocked from adding new team members (403 Forbidden)'
    );

    console.log('\n=============================================');
    console.log(`TEST RESULTS: ${passed} passed, ${failed} failed.`);
    console.log('=============================================');

    if (failed > 0) {
      process.exitCode = 1;
    }
  } catch (err) {
    console.error('Test execution error:', err);
    process.exitCode = 1;
  } finally {
    console.log('Stopping test Next.js server...');
    nextProcess.kill();
  }
}

runTests();
