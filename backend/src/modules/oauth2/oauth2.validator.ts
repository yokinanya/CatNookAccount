import { registerDecorator, ValidationOptions } from 'class-validator';

const ALLOWED_PROTOCOLS = new Set(['https:', 'http:']);
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/**
 * 回调地址必须是 https，或指向本机的 http 地址。
 * 否则 `javascript:`、`data:` 等协议会被授权页直接跳转执行，形成存储型 XSS。
 */
export function isAllowedRedirectUri(value: string) {
  if (typeof value !== 'string' || !value) return false;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  if (!ALLOWED_PROTOCOLS.has(url.protocol)) return false;
  if (url.username || url.password) return false;
  if (url.protocol === 'http:' && !LOOPBACK_HOSTS.has(url.hostname)) return false;

  return true;
}

export function IsRedirectUri(validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isRedirectUri',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && isAllowedRedirectUri(value),
      },
    });
  };
}

export function IsRedirectUriList(validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isRedirectUriList',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: (value: unknown) => {
          if (value === '' || value === undefined || value === null) return true;
          if (typeof value !== 'string') return false;

          const uris = parseRedirectUriList(value);
          return uris !== null && uris.every(isAllowedRedirectUri);
        },
      },
    });
  };
}

// 支持 JSON 数组（历史数据）与换行/空格/逗号分隔的文本（前端表单格式）
export function parseRedirectUriList(value: string): string[] | null {
  const trimmed = value.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (!Array.isArray(parsed)) return null;
      return parsed.map(String).filter(Boolean);
    } catch {
      return null;
    }
  }

  return trimmed
    .split(/[\n,\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}
