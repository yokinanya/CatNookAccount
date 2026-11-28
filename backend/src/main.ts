import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  BadRequestException,
  Logger,
  ValidationError,
  ValidationPipe,
} from '@nestjs/common';
import compression from 'compression';
import connectPgSimple from 'connect-pg-simple';
import express from 'express';
import session from 'express-session';
import path from 'path';
import { AppModule } from './app.module';
import config, {
  resolveAllowedOrigins,
  resolveStaticDirectory,
} from './services/config';
import { db } from './services/postgres';
import {
  createCors,
  createOriginGuard,
  createRequestLog,
  createSecurityHeaders,
} from './middlewares/security';
import { getLoggerService } from './Utils/logger';
import { GlobalResponseInterceptor } from './interceptors/response';
import { GlobalExceptionFilter } from './interceptors/http-exception.filter';
import { GLOBAL_PREFIX } from './types/const';

const SESSION_TABLE = 'user_session';
const MILLISECONDS_PER_SECOND = 1000;
const DEFAULT_VALIDATION_MESSAGE = '请求参数不合法';
const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';
const HTML_CACHE = 'no-cache';
const DEFAULT_CACHE = 'public, max-age=3600';

const PgSessionStore = connectPgSimple(session);

function collectValidationMessage(errors: ValidationError[]): string {
  for (const error of errors) {
    const constraints = error.constraints
      ? Object.values(error.constraints)
      : [];
    if (constraints.length) return constraints[constraints.length - 1];

    if (error.children?.length) {
      const nested = collectValidationMessage(error.children);
      if (nested) return nested;
    }
  }

  return DEFAULT_VALIDATION_MESSAGE;
}

function printBanner() {
  console.log(`

███╗   ██╗██╗   ██╗ █████╗ ███╗   ██╗ ██████╗██╗   ██╗
████╗  ██║╚██╗ ██╔╝██╔══██╗████╗  ██║██╔════╝╚██╗ ██╔╝
██╔██╗ ██║ ╚████╔╝ ███████║██╔██╗ ██║██║      ╚████╔╝ 
██║╚██╗██║  ╚██╔╝  ██╔══██║██║╚██╗██║██║       ╚██╔╝  
██║ ╚████║   ██║   ██║  ██║██║ ╚████║╚██████╗   ██║   
╚═╝  ╚═══╝   ╚═╝   ╚═╝  ╚═╝╚═╝  ╚═══╝ ╚═════╝   ╚═╝   
  
  + Copyright (C) ${new Date().getFullYear()} CatNook All right reserved
  `);
}

function createSessionMiddleware() {
  return session({
    store: new PgSessionStore({
      pool: db,
      tableName: SESSION_TABLE,
      createTableIfMissing: false,
      errorLog: (error: Error) => Logger.error(`会话存储出错：${error.message}`),
    }),
    name: config.session.cookieName,
    secret: config.session.secret,
    resave: false,
    saveUninitialized: false,
    proxy: true,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.session.cookieSecure,
      maxAge: config.session.maxAgeSeconds * MILLISECONDS_PER_SECOND,
      path: '/',
    },
  });
}

// API、OIDC 发现端点和静态资源不参与 SPA 回退
function isSpaFallbackExcluded(pathname: string) {
  return (
    pathname.startsWith(`/${GLOBAL_PREFIX}`) ||
    pathname.startsWith('/.well-known') ||
    pathname.startsWith('/assets/')
  );
}

function mountFrontend(app: NestExpressApplication) {
  if (!config.static.enabled) return;

  const staticRoot = resolveStaticDirectory(config);
  const assetsDir = path.join(staticRoot, 'assets');
  const indexHtml = path.join(staticRoot, 'index.html');

  app.use(
    express.static(staticRoot, {
      index: false,
      setHeaders: (res, filePath) => {
        // 构建产物带内容哈希，可长期缓存
        const cache = filePath.startsWith(assetsDir + path.sep)
          ? IMMUTABLE_CACHE
          : DEFAULT_CACHE;
        res.setHeader('Cache-Control', cache);
      },
    }),
  );

  app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (isSpaFallbackExcluded(req.path)) return next();

    res.setHeader('Cache-Control', HTML_CACHE);
    res.sendFile(indexHtml);
  });
}

async function bootstrap() {
  printBanner();

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: getLoggerService(),
  });

  const allowedOrigins = resolveAllowedOrigins(config);

  app.disable('x-powered-by');
  app.set('trust proxy', config.security.trustProxy);

  app.use(compression());
  app.use(createRequestLog());
  app.use(createCors(allowedOrigins));
  app.use(createSecurityHeaders());
  mountFrontend(app);
  app.use(createOriginGuard(allowedOrigins));
  app.use(createSessionMiddleware());

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // 自动剔除 DTO 中未定义的字段
      transform: true,
      exceptionFactory: (errors: ValidationError[]) =>
        new BadRequestException(collectValidationMessage(errors)),
    }),
  );
  app.useGlobalInterceptors(new GlobalResponseInterceptor());
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.setGlobalPrefix(GLOBAL_PREFIX, {
    exclude: ['.well-known/openid-configuration', '.well-known/jwks.json'],
  });

  app.enableShutdownHooks();
  process.once('SIGTERM', () => {
    void db.end().catch((error: Error) => {
      Logger.error(`关闭数据库连接池失败：${error.message}`);
    });
  });

  await app.listen(config.httpPort);
  Logger.log(`服务已启动：${await app.getUrl()}`);
}

bootstrap();
