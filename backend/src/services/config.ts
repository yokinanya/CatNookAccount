// 读取配置文件。配置缺失或不合法时直接抛错，避免使用隐式默认值启动。
import fs from 'fs-extra';
import path from 'path';

const CONFIG_FILE_NAME = 'config.json';
const CONFIG_PATH_ENV = 'CATNOOK_CONFIG_PATH';
const BACKEND_PACKAGE_NAME = 'nyancy-account-backend';
const MIN_SESSION_SECRET_LENGTH = 32;
const PLACEHOLDER_PATTERN = /change[\s_-]?me/i;
const SECONDS_PER_DAY = 60 * 60 * 24;

const AppConfig = {
  httpPort: 1239,
  database: {
    host: '',
    port: 5432,
    user: '',
    password: '',
    database: '',
    maxConnections: 20,
  },
  session: {
    secret: '',
    cookieName: 'catnook.sid',
    maxAgeSeconds: 7 * SECONDS_PER_DAY,
    // 通过 HTTPS 提供服务时必须保持 true；本地 http 调试可显式关闭。
    cookieSecure: true,
  },
  security: {
    // 反向代理层数。Express 的 trust proxy，1 表示只信任最近一层代理。
    trustProxy: 1 as number | boolean,
    // 留空时自动从 webAuthn.expectedOrigin、oidc.issuer、oidc.publicBaseUrl 推导。
    allowedOrigins: [] as string[],
  },
  log: {
    directory: 'logs',
    maxFiles: '14d',
    maxSize: '20m',
  },
  // 由后端直接托管前端构建产物，省掉独立的静态站点容器
  static: {
    enabled: true,
    directory: 'public',
  },
  ipGeo: {
    serviceUrl: '',
    timeout: 300,
    cacheSize: 2000,
    cacheTtlSeconds: 3600,
  },
  smtpConfig: {
    host: '',
    port: 465,
    // 发件人显示名与地址；留空时回退到 auth.user。
    from: '',
    auth: {
      user: '',
      pass: '',
    },
  },
  webAuthn: {
    rpName: '网站名称',
    rpID: '网站域名，例如 example.com',
    expectedOrigin: '完整的前端网页url，例如 http://example.com:8080',
  },
  oidc: {
    issuer: '',
    publicBaseUrl: '',
    authorizationEndpoint: '',
    jwksKeyId: '',
    signingAlg: 'RS256',
    privateJwk: null as Record<string, any> | null,
    // 仅本地开发可开启；开启后重启会生成新的签名密钥，已签发的 token 立即失效。
    allowEphemeralKey: false,
    accessTokenTtl: 60 * 60,
    idTokenTtl: 10 * 60,
    refreshTokenTtl: 60 * 60 * 24 * 30,
    authorizationCodeTtl: 60 * 3,
    supportedScopes: ['openid', 'profile', 'email'],
  },
};

export type AppConfigShape = typeof AppConfig;

type JsonObject = Record<string, unknown>;

function isRecord(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mergeConfig<T>(defaults: T, value: unknown): T {
  if (!isRecord(defaults)) {
    return value === undefined ? defaults : (value as T);
  }

  if (!isRecord(value)) {
    return defaults;
  }

  const defaultObject = defaults as JsonObject;
  const merged: JsonObject = { ...defaultObject, ...value };

  for (const key of Object.keys(defaultObject)) {
    const defaultValue = defaultObject[key];
    const currentValue = value[key];

    if (isRecord(defaultValue) && isRecord(currentValue)) {
      merged[key] = mergeConfig(defaultValue, currentValue);
    } else if (currentValue === undefined) {
      merged[key] = defaultValue;
    }
  }

  return merged as T;
}

function isBackendRoot(dir: string) {
  const packagePath = path.join(dir, 'package.json');
  if (!fs.existsSync(packagePath)) return false;

  try {
    const packageJson = JSON.parse(fs.readFileSync(packagePath, 'utf8')) as {
      name?: string;
    };
    return packageJson.name === BACKEND_PACKAGE_NAME;
  } catch {
    return false;
  }
}

function findBackendRoot(startPath: string) {
  let current = path.resolve(startPath);

  while (true) {
    if (isBackendRoot(current)) return current;

    const nestedBackend = path.join(current, 'backend');
    if (isBackendRoot(nestedBackend)) return nestedBackend;

    const parent = path.dirname(current);
    if (parent === current) return '';
    current = parent;
  }
}

export function getBackendRoot() {
  return findBackendRoot(process.cwd()) || findBackendRoot(__dirname);
}

export function resolveStaticDirectory(config: AppConfigShape) {
  const root = getBackendRoot() || process.cwd();
  return path.resolve(root, config.static.directory);
}

function resolveConfigPath() {
  const fromEnv = process.env[CONFIG_PATH_ENV]?.trim();
  if (fromEnv) return path.resolve(fromEnv);

  const backendRoot = getBackendRoot();
  if (!backendRoot) {
    throw new Error(
      `无法定位后端根目录（package.json 的 name 应为 ${BACKEND_PACKAGE_NAME}），请通过环境变量 ${CONFIG_PATH_ENV} 指定配置文件路径`,
    );
  }

  return path.join(backendRoot, CONFIG_FILE_NAME);
}

export function normalizeOrigin(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return '';

  try {
    return new URL(trimmed).origin;
  } catch {
    return '';
  }
}

export function resolveAllowedOrigins(config: AppConfigShape) {
  const configured = config.security.allowedOrigins
    .map(normalizeOrigin)
    .filter(Boolean);
  if (configured.length) return Array.from(new Set(configured));

  const derived = [
    config.webAuthn.expectedOrigin,
    config.oidc.issuer,
    config.oidc.publicBaseUrl,
  ]
    .map(normalizeOrigin)
    .filter(Boolean);

  return Array.from(new Set(derived));
}

function validateConfig(config: AppConfigShape) {
  const problems: string[] = [];

  if (!Number.isInteger(config.httpPort) || config.httpPort <= 0) {
    problems.push('httpPort 必须是正整数');
  }
  if (!config.database.host) problems.push('database.host 不能为空');
  if (!config.database.user) problems.push('database.user 不能为空');
  if (!config.database.database) problems.push('database.database 不能为空');
  if (!Number.isInteger(config.database.maxConnections) || config.database.maxConnections <= 0) {
    problems.push('database.maxConnections 必须是正整数');
  }

  const secret = config.session.secret;
  if (!secret) {
    problems.push('session.secret 不能为空');
  } else if (secret.length < MIN_SESSION_SECRET_LENGTH) {
    problems.push(
      `session.secret 至少需要 ${MIN_SESSION_SECRET_LENGTH} 个字符，可用 openssl rand -base64 48 生成`,
    );
  } else if (PLACEHOLDER_PATTERN.test(secret)) {
    problems.push('session.secret 仍是示例占位值，请替换为真实随机值');
  }

  const trustProxy = config.security.trustProxy;
  if (
    typeof trustProxy !== 'boolean' &&
    (!Number.isInteger(trustProxy) || trustProxy < 0)
  ) {
    problems.push('security.trustProxy 必须是布尔值或非负整数');
  }

  if (!config.webAuthn.rpID) problems.push('webAuthn.rpID 不能为空');
  if (!normalizeOrigin(config.webAuthn.expectedOrigin)) {
    problems.push('webAuthn.expectedOrigin 必须是完整的绝对地址');
  }

  if (!resolveAllowedOrigins(config).length) {
    problems.push(
      'security.allowedOrigins 为空，且无法从 webAuthn.expectedOrigin / oidc.issuer 推导出允许来源',
    );
  }

  if (!config.oidc.issuer) {
    problems.push('oidc.issuer 不能为空');
  } else if (!normalizeOrigin(config.oidc.issuer)) {
    problems.push('oidc.issuer 必须是完整的绝对地址');
  }

  if (!config.oidc.privateJwk && !config.oidc.allowEphemeralKey) {
    problems.push(
      'oidc.privateJwk 未配置。生产环境必须固定签名密钥；仅本地开发可设置 oidc.allowEphemeralKey 为 true',
    );
  }

  if (config.static.enabled) {
    const indexHtml = path.join(resolveStaticDirectory(config), 'index.html');
    if (!fs.existsSync(indexHtml)) {
      problems.push(
        `static.enabled 为 true，但未找到前端构建产物：${indexHtml}。请先构建前端并复制到该目录，或把 static.enabled 设为 false`,
      );
    }
  }

  if (problems.length) {
    throw new Error(`配置文件校验失败：\n- ${problems.join('\n- ')}`);
  }
}

function loadConfig() {
  const configPath = resolveConfigPath();

  if (!fs.existsSync(configPath)) {
    throw new Error(
      `未找到配置文件：${configPath}。请参考 deploy/backend/config.example.json 创建`,
    );
  }

  const loaded = JSON.parse(fs.readFileSync(configPath, 'utf8')) as unknown;
  const merged = mergeConfig(AppConfig, loaded);
  validateConfig(merged);
  return merged;
}

const config = loadConfig();

export default config;
