const mysql = require('mysql2/promise');

async function dumpSchema() {
  const conn = await mysql.createConnection({
    host: '127.0.0.1',
    port: 3306,
    user: 'root',
    password: '',
    database: 'inerakt_saas'
  });

  const [tables] = await conn.query('SHOW TABLES');
  const tableKey = Object.keys(tables[0])[0];
  const schema = {};

  for (const t of tables) {
    const tableName = t[tableKey];
    const [cols] = await conn.query(`DESCRIBE \`${tableName}\``);
    schema[tableName] = cols.map(c => `${c.Field} (${c.Type}${c.Null === 'YES' ? ', nullable' : ''}${c.Key ? ', ' + c.Key : ''})`);
  }

  console.log(JSON.stringify(schema, null, 2));
  await conn.end();
}

dumpSchema();
