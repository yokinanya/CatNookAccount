const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const backendRoot = path.resolve(__dirname, '..');
const configPath = path.join(backendRoot, 'config.json');
const sqlPath = path.join(backendRoot, 'sql', 'nya_normal.sql');

const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const sql = fs.readFileSync(sqlPath, 'utf8');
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
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('COMMIT');

    const result = await client.query(
      "select tablename from pg_tables where schemaname = 'public' order by tablename",
    );

    console.log(`Imported schema into ${database.host}:${port}/${database.database}.`);
    console.log(result.rows.map((row) => row.tablename).join('\n'));
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});