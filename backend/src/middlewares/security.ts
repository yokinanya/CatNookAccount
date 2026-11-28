import { Logger } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { normalizeOrigin } from '@/services/config';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const ALLOWED_REQUEST_HEADERS =
  'Content-Type, Authorization, X-Requested-With, Origin, Accept';
const ALLOWED_REQUEST_METHODS = 'GET,POST,PUT,PATCH,DELETE,OPTIONS';
const PREFLIGHT_MAX_AGE_SECONDS = '600';
const FORBIDDEN_STATUS = 403;
const NO_CONTENT_STATUS = 204;
const ASSETS_PREFIX = '/assets/';

// 这些端点使用 Authorization 头做客户端/Bearer 认证，与 Cookie 会话无关，因此不需要来源校验。
const ORIGIN_GUARD_EXEMPT_PATHS = new Set([
  '/api/oauth2/token',
  '/api/oauth2/revoke',
  '/api/oauth2/user',
  '/api/oauth2/userinfo',
]);
const ORIGIN_GUARD_EXEMPT_PREFIXES = ['/.well-known/'];

const forbiddenBody = () => ({
  code: FORBIDDEN_STATUS,
  msg: '请求来源未被允许',
  data: null as null,
  time: Date.now(),
});

export function createSecurityHeaders() {
  return (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    res.removeHeader('X-Powered-By');
    next();
  };
}

export function createCors(allowedOrigins: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const rawOrigin = req.headers.origin;
    const origin =
      typeof rawOrigin === 'string' ? normalizeOrigin(rawOrigin) : '';

    res.setHeader('Vary', 'Origin');

    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', ALLOWED_REQUEST_METHODS);
      res.setHeader('Access-Control-Allow-Headers', ALLOWED_REQUEST_HEADERS);
      res.setHeader('Access-Control-Max-Age', PREFLIGHT_MAX_AGE_SECONDS);
    }

    if (req.method === 'OPTIONS') {
      res.status(NO_CONTENT_STATUS).end();
      return;
    }

    next();
  };
}

function resolveRequestOrigin(req: Request) {
  const origin = req.headers.origin;
  if (typeof origin === 'string') return normalizeOrigin(origin);

  const referer = req.headers.referer;
  if (typeof referer === 'string') return normalizeOrigin(referer);

  return '';
}

function isOriginGuardExempt(pathname: string) {
  if (ORIGIN_GUARD_EXEMPT_PATHS.has(pathname)) return true;
  return ORIGIN_GUARD_EXEMPT_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix),
  );
}

/**
 * 会话 Cookie 只保证 sameSite=lax，跨站 POST 不会携带 Cookie。
 * 这里再对状态变更请求做来源校验，防御同站子域与旧浏览器场景下的 CSRF。
 */
export function createOriginGuard(allowedOrigins: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!STATE_CHANGING_METHODS.has(req.method)) return next();
    if (isOriginGuardExempt(req.path)) return next();

    const requestOrigin = resolveRequestOrigin(req);
    if (requestOrigin && allowedOrigins.includes(requestOrigin)) return next();

    Logger.warn(
      `拒绝来源不可信的请求：${requestOrigin || '缺少 Origin/Referer'} ${req.method} ${req.path}`,
    );
    res.status(FORBIDDEN_STATUS).json(forbiddenBody());
  };
}

export function createRequestLog() {
  return (req: Request, _res: Response, next: NextFunction) => {
    // 静态资源请求不写访问日志，避免刷屏
    if (!req.path.startsWith(ASSETS_PREFIX)) {
      Logger.log(`${req.ip} ${req.method} ${req.originalUrl}`);
    }
    next();
  };
}
