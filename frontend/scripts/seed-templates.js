const mysql = require('mysql2/promise');

async function main() {
  const conn = await mysql.createConnection({
    host: '127.0.0.1',
    port: 3306,
    user: 'root',
    password: '',
    database: 'inerakt_saas',
  });

  await conn.query("UPDATE templates SET status='APPROVED' WHERE id=1");

  const [existing] = await conn.query("SELECT id FROM templates WHERE name = 'festive_discount_sale'");
  if (existing.length === 0) {
    await conn.query(`
      INSERT INTO templates (tenant_id, name, category, language, body, status, created_at, updated_at)
      VALUES 
      (1, 'festive_discount_sale', 'marketing', 'en_US', 'Hello {{1}}, exciting news! Get up to 40% OFF on all hardware products this week. Use promo code {{2}} at checkout. Reply STOP to opt out.', 'APPROVED', NOW(), NOW()),
      (1, 'payment_reminder_urgent', 'utility', 'en_US', 'Dear {{1}}, this is a friendly reminder that invoice #{{2}} for amount {{3}} is due on {{4}}. Please complete the payment using the link: {{5}}.', 'APPROVED', NOW(), NOW())
    `);
  }

  const [templates] = await conn.query('SELECT id, name, category, status FROM templates');
  console.log('Current templates:', templates);
  await conn.end();
}

main().catch(console.error);
