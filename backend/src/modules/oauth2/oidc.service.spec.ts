import { decodeJwt } from 'jose';
import { OauthClient } from '@/entities/OauthClient';
import { User } from '@/entities/User';
import { OidcService } from './oidc.service';

describe('OidcService', () => {
  let service: OidcService;

  beforeEach(() => {
    service = new OidcService();
  });

  it('should expose OIDC provider metadata', () => {
    const metadata = service.getProviderMetadata();

    expect(metadata.issuer).toBeTruthy();
    expect(metadata.authorization_endpoint).toContain('/oauth2/authorize');
    expect(metadata.token_endpoint).toContain('/api/oauth2/token');
    expect(metadata.jwks_uri).toContain('/.well-known/jwks.json');
    expect(metadata.grant_types_supported).toContain('authorization_code');
    expect(metadata.scopes_supported).toContain('openid');
  });

  it('should normalize duplicate scopes', () => {
    expect(service.parseScopes('openid profile openid  email')).toEqual([
      'openid',
      'profile',
      'email',
    ]);
    expect(service.stringifyScopes(['openid', 'profile', 'openid'])).toBe(
      'openid profile',
    );
  });

  it('should build claims according to requested scopes', () => {
    const user = {
      id: 7,
      username: 'alice',
      email: 'alice@example.com',
      verifyToken: '',
      regTime: '2024-01-01T00:00:00.000Z',
    } as User;

    expect(service.buildUserClaims(user, ['openid'])).toEqual({ sub: '7' });
    expect(service.buildUserClaims(user, ['openid', 'profile', 'email'])).toMatchObject({
      sub: '7',
      name: 'alice',
      preferred_username: 'alice',
      email: 'alice@example.com',
      email_verified: true,
    });
  });

  it('should verify S256 PKCE challenges', () => {
    expect(
      service.verifyPkce({
        codeVerifier: 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
        codeChallenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
        codeChallengeMethod: 'S256',
      }),
    ).toBe(true);
  });

  it('should reject non-S256 PKCE challenges', () => {
    expect(
      service.verifyPkce({
        codeVerifier: 'plain-verifier',
        codeChallenge: 'plain-verifier',
        codeChallengeMethod: 'plain',
      }),
    ).toBe(false);
  });

  it('should sign verifiable access and id tokens', async () => {
    const user = {
      id: 7,
      username: 'alice',
      email: 'alice@example.com',
      verifyToken: '',
    } as User;
    const client = { id: 12 } as OauthClient;
    const expiresAt = new Date(Date.now() + 60_000);

    const accessToken = await service.signAccessToken({
      user,
      client,
      scopes: ['openid', 'profile'],
      jti: 'test-token-id',
      expiresAt,
    });
    const verified = await service.verifyAccessToken(accessToken);

    expect(verified.payload.sub).toBe('7');
    expect(verified.payload.aud).toBe('12');
    expect(verified.payload.jti).toBe('test-token-id');
    expect(verified.payload.scope).toBe('openid profile');

    const idToken = await service.signIdToken({
      user,
      client,
      scopes: ['openid', 'profile', 'email'],
      nonce: 'nonce-value',
      accessToken,
      expiresAt,
    });
    const idTokenPayload = decodeJwt(idToken);

    expect(idTokenPayload.sub).toBe('7');
    expect(idTokenPayload.aud).toBe('12');
    expect(idTokenPayload.nonce).toBe('nonce-value');
    expect(idTokenPayload.at_hash).toBeTruthy();
    expect(idTokenPayload.email).toBe('alice@example.com');
  });
});