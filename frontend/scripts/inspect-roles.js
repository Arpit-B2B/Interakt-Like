const mysql = require('mysql2/promise');

async function inspect() {
  const conn = await mysql.createConnection({
    host: '127.0.0.1',
    port: 3306,
    user: 'root',
    password: '',
    database: 'inerakt_saas',
  });

  const [roleTables] = await conn.query('SHOW TABLES LIKE "%role%"');
  console.log('Role tables:', roleTables);

  const [permTables] = await conn.query('SHOW TABLES LIKE "%perm%"');
  console.log('Permission tables:', permTables);

  const [users] = await conn.query('SELECT id, name, email, role, status, permissions FROM users');
  console.log('Users in database:', users);

  const [userCols] = await conn.query('DESCRIBE users');
  const roleCol = userCols.find(c => c.Field === 'role');
  console.log('Users.role column definition:', roleCol);

  await conn.end();
}

inspect().catch(console.error);
