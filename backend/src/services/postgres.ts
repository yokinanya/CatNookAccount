import { Pool } from 'pg';
import config from './config';

const database = config.database;

export const db = new Pool({
  host: database.host,
  port: database.port,
  user: database.user,
  password: database.password,
  database: database.database,
});