const mysql = require('mysql2/promise');

async function testUnit() {
  console.log('=== UNIT TEST: Normalization & Tenant-wide Duplicate Query ===\n');

  const conn = await mysql.createConnection({
    host: '127.0.0.1',
    user: 'root',
    database: 'inerakt_saas',
  });

  function normalizePhone(raw) {
    if (!raw) return { valid: false, formatted: '', digits: '', error: 'Phone number is required.' };
    const str = String(raw).trim().replace(/[\s\-\(\)\.]/g, '');

    if (str.startsWith('+')) {
      const digits = str.slice(1);
      if (!/^\d{7,15}$/.test(digits)) {
        return { valid: false, formatted: str, digits, error: 'Invalid international format' };
      }
      return { valid: true, formatted: str, digits };
    }

    if (str.startsWith('0') && str.length === 11 && /^[6-9]/.test(str.slice(1))) {
      const local = str.slice(1);
      return { valid: true, formatted: `+91${local}`, digits: `91${local}` };
    }

    if (str.length === 10 && /^[6-9]/.test(str)) {
      return { valid: true, formatted: `+91${str}`, digits: `91${str}` };
    }

    if (str.length === 12 && str.startsWith('91')) {
      return { valid: true, formatted: `+${str}`, digits: str };
    }

    if (/^\d{7,15}$/.test(str)) {
      return { valid: true, formatted: `+${str}`, digits: str };
    }

    return { valid: false, formatted: str, digits: str.replace(/\D/g, ''), error: 'Invalid phone' };
  }

  async function findExistingContactByPhone(tenantId, rawPhone, excludeContactId) {
    const norm = normalizePhone(rawPhone);
    const formatted = norm.formatted;
    const digits = norm.digits;
    const rawClean = rawPhone.trim().replace(/[\s\-\(\)\.]/g, '');

    const candidateValues = Array.from(
      new Set([formatted, digits, rawClean, `+${digits}`, `91${digits}`, `+91${digits}`])
    ).filter(Boolean);

    let sql = `
      SELECT c.id, c.name, c.phone, c.company, c.owner_id, u.name as owner_name
      FROM contacts c
      LEFT JOIN users u ON c.owner_id = u.id
      WHERE c.tenant_id = ? 
        AND (
          c.phone IN (${candidateValues.map(() => '?').join(',')})
          OR REPLACE(REPLACE(REPLACE(REPLACE(c.phone, ' ', ''), '-', ''), '+', ''), '(', '') = ?
        )
    `;
    const params = [tenantId, ...candidateValues, digits];

    if (excludeContactId) {
      sql += ' AND c.id != ?';
      params.push(excludeContactId);
    }

    sql += ' LIMIT 1';

    const [rows] = await conn.query(sql, params);
    return rows[0] || null;
  }

  // Test cases:
  // Rajesh Mehra is in tenant 1 with phone '+919811122233'
  const formatsToTest = [
    '+919811122233',
    '9811122233',
    '+91 98111 22233',
    '+91-98111-22233',
    '09811122233',
    '919811122233',
  ];

  for (const fmt of formatsToTest) {
    const found = await findExistingContactByPhone(1, fmt);
    if (!found) {
      throw new Error(`Failed to match phone format: "${fmt}"`);
    }
    console.log(`Format "${fmt}" -> MATCHED: ID ${found.id} ("${found.name}", ${found.phone})`);
  }

  // Test unique non-existing phone
  const nonExisting = await findExistingContactByPhone(1, '+919999900000');
  if (nonExisting) {
    throw new Error('Non-existing phone unexpectedly matched!');
  }
  console.log('Format "+919999900000" -> Correctly returned null (no duplicate)');

  // Test DB-level unique constraint
  console.log('\n--- Testing MySQL unique index constraint on contacts(tenant_id, phone) ---');
  try {
    await conn.query(
      "INSERT INTO contacts (tenant_id, name, phone, status, lead_score, lead_category) VALUES (1, 'Duplicate Test', '+919811122233', 'lead', 10, 'warm')"
    );
    throw new Error('MySQL UNIQUE constraint failed: duplicate was allowed!');
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      console.log('SUCCESS: MySQL rejected duplicate with ER_DUP_ENTRY as expected!');
    } else {
      throw err;
    }
  }

  await conn.end();
  console.log('\n=== ALL UNIT & DATABASE TESTS PASSED! ===');
}

testUnit().catch((err) => {
  console.error('Test error:', err);
  process.exit(1);
});
