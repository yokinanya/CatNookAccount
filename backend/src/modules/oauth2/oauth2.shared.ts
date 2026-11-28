import type { OauthClient } from '@/entities/OauthClient';
import { isAllowedRedirectUri } from './oauth2.validator';

export const DEFAULT_ALLOWED_SCOPES = 'openid profile email';
export const DEFAULT_GRANT_TYPES = 'authorization_code refresh_token';
export const DEFAULT_RESPONSE_TYPES = 'code';
export const DEFAULT_TOKEN_ENDPOINT_AUTH_METHOD = 'client_secret_basic';

export function parseClientList(value: string | undefined, fallback: string[]) {
  if (!value) return fallback;

  try {
    const parsed = JSON.parse(value) as unknown;
    if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
  } catch {
    return value
      .split(/[\n,\s]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return fallback;
}

export function getRedirectUris(client: OauthClient) {
  return parseClientList(client.redirectUris, [client.redirect]).filter(
    Boolean,
  );
}

export function isRedirectUriAllowed(client: OauthClient, redirectUri: string) {
  if (!isAllowedRedirectUri(redirectUri)) return false;
  return getRedirectUris(client).includes(redirectUri);
}

export function normalizeAllowedScopes(
  value: string | undefined,
  supportedScopes: string[],
) {
  const supportedScopeSet = new Set(supportedScopes);
  const scopes = parseClientList(value || DEFAULT_ALLOWED_SCOPES, [
    ...supportedScopes,
  ]).filter((scope) => supportedScopeSet.has(scope));

  if (supportedScopeSet.has('openid') && !scopes.includes('openid')) {
    scopes.unshift('openid');
  }

  return (scopes.length ? scopes : supportedScopes).join(' ');
}
