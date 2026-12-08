const path = require('path');
const { execFileSync } = require('child_process');

const MIGRATION_SCRIPTS = [
  'migrate-rbac.js',
  'migrate-groups-campaigns.js',
  'migrate-departments-scoping.js',
  'migrate-campaign-access.js',
  'migrate-pwa-push.js',
  'migrate-2fa-otp.js',
  'migrate-whatsapp-app-secret.js',
  'migrate-manager-id.js',
  'migrate-manager-view.js',
];

function main() {
  console.log('=== Running all database schema migrations ===');
  for (const scriptName of MIGRATION_SCRIPTS) {
    const fullPath = path.join(__dirname, scriptName);
    console.log(`\n> Running ${scriptName}...`);
    execFileSync(process.execPath, [fullPath], {
      cwd: path.resolve(__dirname, '..'),
      stdio: 'inherit',
      env: process.env,
    });
  }
  console.log('\n=== All database migrations completed successfully ===');
}

main();
