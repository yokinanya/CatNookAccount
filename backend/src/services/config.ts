// 读取配置文件
import { Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import fs from 'fs-extra';
import path from 'path';

const AppConfig = {
  httpPort: 1239,
  database: {
    host: '',
    port: 5432,
    user: '',
    password: '',
    database: '',
  },
  session: {
    secret: '',
  },
  isReverseProxy: false,
  isCdn: false,
  ipGeo: {
    serviceUrl: '',
    timeout: 800,
  },
  smtpConfig: {
    host: '',
    port: 465,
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
    accessTokenTtl: 60 * 60,
    idTokenTtl: 10 * 60,
    refreshTokenTtl: 60 * 60 * 24 * 30,
    authorizationCodeTtl: 60 * 3,
    supportedScopes: ['openid', 'profile', 'email'],
  },
};

const CONFIG_FILE_NAME = 'config.json';
const BACKEND_PACKAGE_NAME = 'nyancy-account-backend';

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

function resolveConfigPath() {
  const backendRoot =
    findBackendRoot(process.cwd()) || findBackendRoot(__dirname);
  return path.join(backendRoot || process.cwd(), CONFIG_FILE_NAME);
}

function readConfig(configPath: string) {
  const legacyConfigPath = path.resolve(process.cwd(), CONFIG_FILE_NAME);
  const sourcePath = fs.existsSync(configPath)
    ? configPath
    : legacyConfigPath !== configPath && fs.existsSync(legacyConfigPath)
      ? legacyConfigPath
      : '';

  if (!sourcePath) return null;

  const loaded = JSON.parse(fs.readFileSync(sourcePath, 'utf8')) as unknown;
  const merged = mergeConfig(AppConfig, loaded);
  ensureGeneratedConfigValues(merged);

  if (sourcePath !== configPath) {
    Logger.warn(
      `检测到旧位置配置文件：${sourcePath}，将使用并同步到：${configPath}`,
    );
  }

  writeConfigIfChanged(configPath, merged);
  return merged;
}

function writeConfigIfChanged(configPath: string, config: typeof AppConfig) {
  const content = `${JSON.stringify(config, null, 2)}\n`;
  if (
    fs.existsSync(configPath) &&
    fs.readFileSync(configPath, 'utf8') === content
  ) {
    return;
  }

  fs.ensureDirSync(path.dirname(configPath));
  fs.writeFileSync(configPath, content);
}

function ensureGeneratedConfigValues(config: typeof AppConfig) {
  if (!config.session.secret) {
    config.session.secret = randomUUID();
  }
}

export default (() => {
  const configPath = resolveConfigPath();
  const config = readConfig(configPath);

  if (config) return config;

  Logger.warn(`未检测到配置文件，正在尝试自动创建：${configPath}`);
  ensureGeneratedConfigValues(AppConfig);
  writeConfigIfChanged(configPath, AppConfig);
  return AppConfig;
})();
