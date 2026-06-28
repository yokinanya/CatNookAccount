import { Test, TestingModule } from '@nestjs/testing';
import { EntityManager } from '@mikro-orm/core';
import { getRepositoryToken } from '@mikro-orm/nestjs';
import { OauthAccessToken } from '@/entities/OauthAccessToken';
import { OauthAuthCode } from '@/entities/OauthAuthCode';
import { OauthAuthorization } from '@/entities/OauthAuthorization';
import { OauthClient } from '@/entities/OauthClient';
import { OauthRefreshToken } from '@/entities/OauthRefreshToken';
import { User } from '@/entities/User';
import { OidcService } from './oidc.service';
import { Oauth2Service } from './oauth2.service';

describe('Oauth2Service', () => {
  let service: Oauth2Service;
  let oauthClientRepository: ReturnType<typeof createRepositoryMock>;
  let oauthAuthCodeRepository: ReturnType<typeof createRepositoryMock>;
  let oauthAccessTokenRepository: ReturnType<typeof createRepositoryMock>;
  let oauthRefreshTokenRepository: ReturnType<typeof createRepositoryMock>;
  let oauthAuthorizationRepository: ReturnType<typeof createRepositoryMock>;
  let userRepository: ReturnType<typeof createRepositoryMock>;
  let em: {
    persist: jest.Mock;
    flush: jest.Mock;
  };
  let oidcService: {
    parseScopes: jest.Mock;
    stringifyScopes: jest.Mock;
    getSupportedScopes: jest.Mock;
    getAuthorizationCodeTtl: jest.Mock;
    getAccessTokenTtl: jest.Mock;
    getIdTokenTtl: jest.Mock;
    getRefreshTokenTtl: jest.Mock;
    verifyPkce: jest.Mock;
    signAccessToken: jest.Mock;
    signIdToken: jest.Mock;
    verifyAccessToken: jest.Mock;
  };

  beforeEach(async () => {
    oauthClientRepository = createRepositoryMock();
    oauthAuthCodeRepository = createRepositoryMock();
    oauthAccessTokenRepository = createRepositoryMock();
    oauthRefreshTokenRepository = createRepositoryMock();
    oauthAuthorizationRepository = createRepositoryMock();
    userRepository = createRepositoryMock();
    em = {
      persist: jest.fn().mockReturnThis(),
      flush: jest.fn().mockResolvedValue(undefined),
    };
    oidcService = {
      parseScopes: jest.fn((scope?: string) =>
        Array.from(
          new Set(
            (scope || '')
              .split(/\s+/)
              .map((item) => item.trim())
              .filter(Boolean),
          ),
        ),
      ),
      stringifyScopes: jest.fn((scopes: string[]) =>
        Array.from(new Set(scopes)).join(' '),
      ),
      getSupportedScopes: jest.fn(() => ['openid', 'profile', 'email']),
      getAuthorizationCodeTtl: jest.fn(() => 180),
      getAccessTokenTtl: jest.fn(() => 3600),
      getIdTokenTtl: jest.fn(() => 600),
      getRefreshTokenTtl: jest.fn(() => 3600),
      verifyPkce: jest.fn(() => true),
      signAccessToken: jest.fn(async () => 'signed-access-token'),
      signIdToken: jest.fn(async () => 'signed-id-token'),
      verifyAccessToken: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        Oauth2Service,
        { provide: getRepositoryToken(OauthClient), useValue: oauthClientRepository },
        { provide: getRepositoryToken(OauthAuthCode), useValue: oauthAuthCodeRepository },
        { provide: getRepositoryToken(OauthAccessToken), useValue: oauthAccessTokenRepository },
        { provide: getRepositoryToken(OauthRefreshToken), useValue: oauthRefreshTokenRepository },
        { provide: getRepositoryToken(OauthAuthorization), useValue: oauthAuthorizationRepository },
        { provide: getRepositoryToken(User), useValue: userRepository },
        { provide: EntityManager, useValue: em },
        { provide: OidcService, useValue: oidcService },
      ],
    }).compile();

    service = module.get<Oauth2Service>(Oauth2Service);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should reject PKCE methods other than S256', async () => {
    oauthClientRepository.findOne.mockResolvedValue(
      oauthClient({ requirePkce: false }),
    );

    await expect(
      service.authorize(
        { uid: 7 },
        {
          client_id: '12',
          redirect_uri: 'https://client.example.com/callback',
          response_type: 'code',
          scope: 'openid',
          state: '',
          code_challenge: 'plain-challenge',
          code_challenge_method: 'plain',
        },
      ),
    ).rejects.toThrow('PKCE 仅支持 S256');
    expect(userRepository.findOne).not.toHaveBeenCalled();
  });

  it('should fail token exchange when code was consumed concurrently', async () => {
    const client = oauthClient({ tokenEndpointAuthMethod: 'client_secret_post' });
    oauthClientRepository.findOne.mockResolvedValue(client);
    oauthAuthCodeRepository.findOne.mockResolvedValue({
      id: 'auth-code',
      userId: 7,
      clientId: client.id,
      scopes: 'openid profile',
      redirectUri: 'https://client.example.com/callback',
      codeChallenge: 'challenge',
      codeChallengeMethod: 'S256',
      expiredAt: new Date(Date.now() + 60_000),
    });
    userRepository.findOne.mockResolvedValue({ id: 7, username: 'alice' });
    oauthAuthCodeRepository.nativeUpdate.mockResolvedValue(0);

    await expect(
      service.getToken('', {
        grant_type: 'authorization_code',
        client_id: client.id,
        client_secret: client.secret,
        redirect_uri: 'https://client.example.com/callback',
        code: 'auth-code',
        code_verifier: 'verifier',
      }),
    ).rejects.toThrow('Code 已被使用');
    expect(oauthAuthCodeRepository.nativeUpdate).toHaveBeenCalledWith(
      { id: 'auth-code', usedAt: null },
      { usedAt: expect.any(Date) },
    );
    expect(oauthAccessTokenRepository.create).not.toHaveBeenCalled();
  });

  it('should not resolve expired or revoked fallback access tokens', async () => {
    oidcService.verifyAccessToken.mockRejectedValue(new Error('not a jwt'));
    oauthAccessTokenRepository.findOne.mockResolvedValueOnce({
      id: 'expired-token',
      expiredAt: new Date(Date.now() - 1_000),
      revokedAt: null,
    });
    oauthAccessTokenRepository.findOne.mockResolvedValueOnce({
      id: 'revoked-token',
      expiredAt: new Date(Date.now() + 60_000),
      revokedAt: new Date(),
    });

    await expect(
      (service as unknown as { resolveAccessToken: (token: string) => Promise<unknown> }).resolveAccessToken(
        'expired-token',
      ),
    ).resolves.toBeNull();
    await expect(
      (service as unknown as { resolveAccessToken: (token: string) => Promise<unknown> }).resolveAccessToken(
        'revoked-token',
      ),
    ).resolves.toBeNull();
  });

  it('should extend refresh token expiry when reusing it', async () => {
    const client = oauthClient();
    const refreshToken = {
      id: 'refresh-token',
      access_token_id: 'old-access-token',
      userId: 7,
      clientId: client.id,
      scopes: 'profile',
      expiredAt: new Date(Date.now() + 60_000),
      revokedAt: null as Date | null,
    };
    oauthRefreshTokenRepository.findOne.mockResolvedValue(refreshToken);
    userRepository.findOne.mockResolvedValue({ id: 7, username: 'alice' });
    oauthAccessTokenRepository.create.mockImplementation((value) => value);
    oauthAuthorizationRepository.findOne.mockResolvedValue(null);
    oauthAuthorizationRepository.create.mockImplementation((value) => value);

    await (
      service as unknown as {
        refreshTokenGrant: (
          client: OauthClient,
          body: { refresh_token: string },
        ) => Promise<Record<string, unknown>>;
      }
    ).refreshTokenGrant(client, { refresh_token: refreshToken.id });

    expect(refreshToken.expiredAt.getTime()).toBeGreaterThan(
      Date.now() + 3_500_000,
    );
    expect(refreshToken.access_token_id).not.toBe('old-access-token');
    expect(em.persist).toHaveBeenCalled();
  });
});

function createRepositoryMock() {
  return {
    findOne: jest.fn(),
    find: jest.fn(),
    findAndCount: jest.fn(),
    nativeDelete: jest.fn(),
    nativeUpdate: jest.fn(),
    create: jest.fn((value) => value),
  };
}

function oauthClient(overrides: Partial<OauthClient> = {}) {
  return {
    id: 12,
    secret: 'client-secret',
    redirect: 'https://client.example.com/callback',
    redirectUris: '',
    allowedScopes: 'openid profile email',
    requirePkce: true,
    tokenEndpointAuthMethod: 'client_secret_basic',
    ...overrides,
  } as OauthClient;
}
