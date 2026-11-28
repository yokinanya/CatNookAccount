import * as winston from 'winston';
import { format } from 'winston';
import { WinstonModule } from 'nest-winston';
import 'winston-daily-rotate-file';

import config from '@/services/config';

const LOG_LEVEL = process.env.LOG_LEVEL || 'info';
const DATE_PATTERN = 'YYYY-MM-DD';
const MAX_LOG_FILES = config.log.maxFiles;
const MAX_LOG_SIZE = config.log.maxSize;

export function getLoggerService() {
  const myFormat = format.combine(
    format.colorize(),
    format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    format.printf(
      (info) => `[${info.timestamp}] [${info.level}]: ${info.message}`,
    ),
  );

  const rotate = (level: 'warn' | undefined, filename: string) =>
    new winston.transports.DailyRotateFile({
      dirname: config.log.directory,
      filename,
      datePattern: DATE_PATTERN,
      maxFiles: MAX_LOG_FILES,
      maxSize: MAX_LOG_SIZE,
      zippedArchive: true,
      level,
      format: myFormat,
    });

  const logger = winston.createLogger({
    level: LOG_LEVEL,
    transports: [
      new winston.transports.Console({ format: myFormat }),
      rotate('warn', 'error-%DATE%.log'),
      rotate(undefined, 'all-%DATE%.log'),
    ],
  });

  return WinstonModule.createLogger({ instance: logger });
}
