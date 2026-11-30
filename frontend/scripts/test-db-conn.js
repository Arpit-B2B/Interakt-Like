const mysql = require('mysql2/promise');

async function testDb() {
  try {
    const connection = await mysql.createConnection({
      host: '127.0.0.1',
      port: 3306,
      user: 'root',
      password: '',
      database: 'inerakt_saas'
    });
    console.log('Successfully connected to MySQL database: inerakt_saas');
    const [rows] = await connection.query('SELECT COUNT(*) as count FROM users');
    console.log('Total users in database:', rows[0].count);
    const [tenants] = await connection.query('SELECT id, name FROM tenants LIMIT 5');
    console.log('Tenants:', tenants);
    await connection.end();
  } catch (err) {
    console.error('Database connection failed:', err);
    process.exit(1);
  }
}

testDb();
