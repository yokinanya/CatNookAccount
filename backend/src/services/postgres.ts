import { Logger } from '@nestjs/common';
import { Pool } from 'pg';
import config from './config';

const database = config.database;
const IDLE_TIMEOUT_MS = 10_000;
const CONNECT_TIMEOUT_MS = 5_000;

export const db = new Pool({
  host: database.host,
  port: database.port,
  user: database.user,
  password: database.password,
  database: database.database,
  max: database.maxConnections,
  idleTimeoutMillis: IDLE_TIMEOUT_MS,
  connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
  application_name: 'catnook-account',
});

// pg 的空闲连接报错会触发 error 事件，未监听会导致进程退出。
db.on('error', (err) => {
  Logger.error(`PostgreSQL 连接池错误：${err.message}`);
});
