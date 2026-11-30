const mysql = require('mysql2/promise');

async function runTest() {
  console.log('=== TEST SUITE: Contact Duplicate Prevention Across Workspace ===\n');

  const conn = await mysql.createConnection({
    host: '127.0.0.1',
    user: 'root',
    database: 'inerakt_saas',
  });

  // Fetch token for testing
  // Get an existing user
  const [users] = await conn.query("SELECT id, email, password FROM users WHERE email = 'admin@zenith.com' OR role = 'System Admin' LIMIT 1");
  if (users.length === 0) {
    throw new Error('No admin user found to test');
  }
  const user = users[0];
  console.log('Testing as user:', user.email);

  // Authenticate via Next.js API or use direct HTTP
  const loginRes = await fetch('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: user.email, password: 'password' }),
  });
  
  let cookieHeader = '';
  if (loginRes.ok) {
    const setCookie = loginRes.headers.get('set-cookie');
    if (setCookie) {
      cookieHeader = setCookie.split(';')[0];
    }
  }

  // Pre-cleanup any test contact
  await conn.query("DELETE FROM contacts WHERE phone = '+919876543999' OR phone = '9876543999'");

  console.log('\n--- Test 1: Attempt to create contact with phone already in workspace (+919811122233) ---');
  const res1 = await fetch('http://localhost:3000/api/contacts', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookieHeader,
    },
    body: JSON.stringify({
      name: 'Duplicate Rajesh Attempt',
      phone: '+919811122233', // Rajesh Mehra's phone
    }),
  });
  const data1 = await res1.json();
  console.log('Status:', res1.status);
  console.log('Response:', data1);
  if (res1.status === 409 && data1.error_code === 'DUPLICATE_CONTACT') {
    console.log('PASSED: Duplicate correctly rejected with HTTP 409 Conflict.');
  } else {
    throw new Error('FAILED: Expected 409 DUPLICATE_CONTACT');
  }

  console.log('\n--- Test 2: Attempt to create duplicate using different formatting (9811122233 without +91) ---');
  const res2 = await fetch('http://localhost:3000/api/contacts', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookieHeader,
    },
    body: JSON.stringify({
      name: 'Alternate Format Rajesh Attempt',
      phone: '9811122233', // No country code, should normalize to +919811122233
    }),
  });
  const data2 = await res2.json();
  console.log('Status:', res2.status);
  console.log('Response:', data2);
  if (res2.status === 409 && data2.error_code === 'DUPLICATE_CONTACT') {
    console.log('PASSED: Alternate phone formatting duplicate correctly caught and rejected.');
  } else {
    throw new Error('FAILED: Alternate formatting should have been detected as duplicate.');
  }

  console.log('\n--- Test 3: Attempt to create duplicate with spaces and dashes ("+91 98111-22233") ---');
  const res3 = await fetch('http://localhost:3000/api/contacts', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookieHeader,
    },
    body: JSON.stringify({
      name: 'Punctuation Rajesh Attempt',
      phone: '+91 98111-22233',
    }),
  });
  const data3 = await res3.json();
  console.log('Status:', res3.status);
  console.log('Response:', data3);
  if (res3.status === 409 && data3.error_code === 'DUPLICATE_CONTACT') {
    console.log('PASSED: Punctuation & spaces variant correctly caught and rejected.');
  } else {
    throw new Error('FAILED: Punctuation variant should have been detected as duplicate.');
  }

  console.log('\n--- Test 4: Create a new contact with unique phone (+919876543999) ---');
  const res4 = await fetch('http://localhost:3000/api/contacts', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookieHeader,
    },
    body: JSON.stringify({
      name: 'Unique Test Contact',
      phone: '+919876543999',
      company: 'Unique Corp',
    }),
  });
  const data4 = await res4.json();
  console.log('Status:', res4.status);
  console.log('Response:', data4);
  if (res4.status === 201 && data4.data?.id) {
    console.log('PASSED: Unique contact successfully created.');
  } else {
    throw new Error('FAILED: Unique contact creation failed.');
  }
  const newContactId = data4.data.id;

  console.log('\n--- Test 5: Immediate duplicate attempt of newly created contact ---');
  const res5 = await fetch('http://localhost:3000/api/contacts', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookieHeader,
    },
    body: JSON.stringify({
      name: 'Impostor Contact',
      phone: '9876543999', // Without +91
    }),
  });
  const data5 = await res5.json();
  console.log('Status:', res5.status);
  console.log('Response:', data5);
  if (res5.status === 409 && data5.error_code === 'DUPLICATE_CONTACT') {
    console.log('PASSED: Immediate duplicate of new contact correctly blocked.');
  } else {
    throw new Error('FAILED: Duplicate should have been blocked.');
  }

  // Cleanup test contact
  await conn.query('DELETE FROM contacts WHERE id = ?', [newContactId]);
  console.log('\nCleaned up test contact id:', newContactId);

  await conn.end();
  console.log('\n=== ALL 5 DUPLICATE PREVENTION TESTS PASSED SUCCESSFULLY! ===\n');
}

runTest().catch((err) => {
  console.error('Test Suite Failed:', err);
  process.exit(1);
});
