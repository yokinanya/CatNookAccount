const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const uid = Number(process.argv[2] || 1);

if (!Number.isInteger(uid) || uid <= 0) {
  console.error('Usage: pnpm set-admin [uid]');
  process.exit(1);
}

const backendRoot = path.resolve(__dirname, '..');
const configPath = path.join(backendRoot, 'config.json');

const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const database = config.database || {};
const port = Number(database.port || 5432);

const pool = new Pool({
  host: database.host,
  port,
  user: database.user,
  password: database.password,
  database: database.database,
});

async function main() {
  const result = await pool.query(
    'update "user" set role = $1 where id = $2 returning id, username, role',
    ['admin', uid],
  );

  if (result.rowCount === 0) {
    throw new Error(`User ${uid} does not exist.`);
  }

  const user = result.rows[0];
  console.log(`Configured user ${user.id} (${user.username || 'no username'}) as admin.`);
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });