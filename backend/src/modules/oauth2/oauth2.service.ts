import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager, EntityRepository, serialize } from '@mikro-orm/core';
import {
  randomString,
  timingSafeEqualString,
} from '@/Utils';
import { OauthClient } from '@/entities/OauthClient';
import { OauthAuthCode } from '@/entities/OauthAuthCode';
import { OauthAccessToken } from '@/entities/OauthAccessToken';
import { OauthRefreshToken } from '@/entities/OauthRefreshToken';
import { OauthAuthorization } from '@/entities/OauthAuthorization';
import { User } from '@/entities/User';
import { OidcService } from './oidc.service';
import { Oauth2HttpException } from './oauth2.exception';
import { AuthorizeDto, OauthBodyDto, RevokeTokenDto } from './oauth2.dto';
import {
  DEFAULT_TOKEN_ENDPOINT_AUTH_METHOD,
  isRedirectUriAllowed,
  parseClientList,
} from './oauth2.shared';

const AUTHORIZATION_CODE_PREFIX = '0';
const AUTHORIZATION_CODE_RANDOM_LENGTH = 66;
const REFRESH_TOKEN_RANDOM_LENGTH = 78;
const BANNED_STATUS = -1;

@Injectable()
export class Oauth2Service {
  constructor(
    @InjectRepository(OauthClient)
    private readonly oauthClientRepository: EntityRepository<OauthClient>,
    @InjectRepository(OauthAuthCode)
    private readonly oauthAuthCodeRepository: EntityRepository<OauthAuthCode>,
    @InjectRepository(OauthAccessToken)
    private readonly oauthAccessTokenRepository: EntityRepository<OauthAccessToken>,
    @InjectRepository(OauthRefreshToken)
    private readonly oauthRefreshTokenRepository: EntityRepository<OauthRefreshToken>,
    @InjectRepository(OauthAuthorization)
    private readonly oauthAuthorizationRepository: EntityRepository<OauthAuthorization>,
    @InjectRepository(User)
    private readonly userRepository: EntityRepository<User>,
    private readonly em: EntityManager,
    private readonly oidcService: OidcService,
  ) {}

  // 生成授权 Code
  async authorize(session: Record<string, any>, query: AuthorizeDto) {
    const {
      client_id,
      redirect_uri,
      response_type,
      scope,
      state,
      nonce,
      code_challenge,
      code_challenge_method,
    } = query;

    if (response_type !== 'code') {
      throw new HttpException('不支持的响应类型', HttpStatus.BAD_REQUEST);
    }

    const client = await this.oauthClientRepository.findOne({
      id: Number(client_id),
    });
    if (!client) throw new NotFoundException('客户端不存在');

    if (!isRedirectUriAllowed(client, redirect_uri)) {
      throw new HttpException('重定向Url不匹配', HttpStatus.EXPECTATION_FAILED);
    }

    const requestedScopes = this.oidcService.parseScopes(scope);
    this.assertScopesAllowed(client, requestedScopes);

    const challengeMethod = code_challenge ? code_challenge_method : undefined;
    if (client.requirePkce && !code_challenge) {
      throw new HttpException(
        '请提供 PKCE code_challenge',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (code_challenge && challengeMethod !== 'S256') {
      throw new HttpException('PKCE 仅支持 S256', HttpStatus.BAD_REQUEST);
    }

    const user = await this.userRepository.findOne({ id: session['uid'] });
    if (!user) throw new NotFoundException('用户不存在');
    if (user.status === BANNED_STATUS) {
      throw new HttpException('账号已被封禁', HttpStatus.FORBIDDEN);
    }

    // 同一用户对同一客户端只保留最新的授权码
    await this.oauthAuthCodeRepository.nativeDelete({
      userId: user.id,
      clientId: client.id,
    });

    const code =
      AUTHORIZATION_CODE_PREFIX +
      randomString(AUTHORIZATION_CODE_RANDOM_LENGTH).toLowerCase() +
      Date.now();

    const newCode = this.oauthAuthCodeRepository.create({
      id: code,
      userId: user.id,
      clientId: client.id,
      scopes: this.oidcService.stringifyScopes(requestedScopes),
      redirectUri: redirect_uri,
      nonce,
      codeChallenge: code_challenge,
      codeChallengeMethod: challengeMethod,
      authTime: new Date(),
      expiredAt: new Date(
        Date.now() + this.oidcService.getAuthorizationCodeTtl() * 1000,
      ),
    });

    try {
      await this.em.persist(newCode).flush();
    } catch (error) {
      Logger.error(
        `保存授权码失败：${error instanceof Error ? error.stack : String(error)}`,
      );
      throw error;
    }

    return { msg: '获取成功', data: { state, code } };
  }

  // 验证 code，返回 token
  async getToken(authorization: string, body: OauthBodyDto) {
    const client = await this.authenticateClient(authorization, body);

    if (body.grant_type === 'refresh_token') {
      return await this.refreshTokenGrant(client, body);
    }

    if (body.grant_type !== 'authorization_code') {
      throw new HttpException('不支持的授权类型', HttpStatus.BAD_REQUEST);
    }
    if (!body.code)
      throw new HttpException('无效的授权码', HttpStatus.BAD_REQUEST);
    if (!body.redirect_uri)
      throw new HttpException('请填写回调地址', HttpStatus.BAD_REQUEST);

    if (!isRedirectUriAllowed(client, body.redirect_uri)) {
      throw new BadRequestException('重定向 Url 地址错误');
    }

    const authCode = await this.oauthAuthCodeRepository.findOne({
      id: body.code,
    });
    if (!authCode) throw new BadRequestException('Code 不存在');
    if (authCode.clientId !== client.id) throw new BadRequestException('Code 与客户端不匹配');
    if (authCode.redirectUri && authCode.redirectUri !== body.redirect_uri) {
      throw new BadRequestException('Code 与回调地址不匹配');
    }
    if (authCode.usedAt) {
      throw new HttpException('Code 已被使用', HttpStatus.PRECONDITION_FAILED);
    }
    if (new Date(authCode.expiredAt) < new Date()) {
      await this.oauthAuthCodeRepository.nativeDelete({ id: body.code });
      throw new HttpException('Code 已过期', HttpStatus.PRECONDITION_FAILED);
    }

    this.assertPkceForPublicClient(client, authCode, body.code_verifier);

    const user = await this.userRepository.findOne({ id: authCode.userId });
    if (!user) throw new NotFoundException('用户不存在');
    if (user.status === BANNED_STATUS) {
      throw new HttpException('账号已被封禁', HttpStatus.FORBIDDEN);
    }

    const usedAt = new Date();
    const usedCount = await this.oauthAuthCodeRepository.nativeUpdate(
      { id: authCode.id, usedAt: null },
      { usedAt },
    );
    if (usedCount === 0) {
      throw new HttpException('Code 已被使用', HttpStatus.PRECONDITION_FAILED);
    }

    return await this.issueTokenResponse({
      user,
      client,
      scopes: this.oidcService.parseScopes(authCode.scopes),
      nonce: authCode.nonce,
      authTime: authCode.authTime,
    });
  }

  async revokeToken(authorization: string, body: RevokeTokenDto) {
    const client = await this.authenticateClient(authorization, body);
    const accessToken = await this.resolveAccessToken(body.token);
    const refreshToken = await this.oauthRefreshTokenRepository.findOne({
      id: body.token,
    });

    if (accessToken && accessToken.clientId === client.id) {
      accessToken.revokedAt = new Date();
      accessToken.updatedAt = new Date();
      await this.em.flush();
      return {};
    }

    if (refreshToken && refreshToken.clientId === client.id) {
      refreshToken.revokedAt = new Date();
      await this.oauthAccessTokenRepository.nativeUpdate(
        { id: refreshToken.access_token_id },
        { revokedAt: new Date(), updatedAt: new Date() },
      );
      await this.em.flush();
    }

    return {};
  }

  // 返回用户信息
  async userInfo(authorization: string, rawClaims = false) {
    const accessToken = this.extractBearerToken(authorization);
    const record = await this.resolveAccessToken(accessToken);

    if (!record) {
      throw new Oauth2HttpException(
        'invalid_token',
        'access_token 无效或已过期',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const user = await this.userRepository.findOne({ id: record.userId });
    if (!user) throw new NotFoundException('用户不存在');
    if (user.status === BANNED_STATUS) {
      throw new Oauth2HttpException(
        'invalid_token',
        '账号已被封禁',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const scopes = this.oidcService.parseScopes(record.scopes);
    if (rawClaims) {
      return this.oidcService.buildUserClaims(user, scopes);
    }

    const payload = serialize(user);
    delete payload.password;
    delete payload.verifyToken;
    delete payload.apikey;
    delete payload.authDevice;
    return { msg: '获取成功', data: payload };
  }

  private extractBearerToken(authorization?: string) {
    if (!authorization) {
      throw new Oauth2HttpException(
        'invalid_token',
        'Authorization 不能为空',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const [bearer, accessToken] = authorization.split(' ');
    if (bearer !== 'Bearer' || !accessToken) {
      throw new Oauth2HttpException(
        'invalid_token',
        'Authorization 格式错误',
        HttpStatus.UNAUTHORIZED,
      );
    }

    return accessToken;
  }

  private assertPkceForPublicClient(
    client: OauthClient,
    authCode: OauthAuthCode,
    codeVerifier?: string,
  ) {
    const authMethod =
      client.tokenEndpointAuthMethod || DEFAULT_TOKEN_ENDPOINT_AUTH_METHOD;

    if (authMethod === 'none' && !authCode.codeChallenge) {
      throw new HttpException(
        '公共客户端必须使用 PKCE',
        HttpStatus.BAD_REQUEST,
      );
    }

    if (
      !this.oidcService.verifyPkce({
        codeVerifier,
        codeChallenge: authCode.codeChallenge,
        codeChallengeMethod: authCode.codeChallengeMethod,
      })
    ) {
      throw new HttpException('PKCE 校验失败', HttpStatus.BAD_REQUEST);
    }
  }

  private async refreshTokenGrant(client: OauthClient, body: OauthBodyDto) {
    if (!body.refresh_token) {
      throw new HttpException('refresh_token 不能为空', HttpStatus.BAD_REQUEST);
    }

    const refreshToken = await this.oauthRefreshTokenRepository.findOne({
      id: body.refresh_token,
    });
    if (!refreshToken || refreshToken.revokedAt) {
      throw new HttpException(
        'refresh_token 无效',
        HttpStatus.PRECONDITION_FAILED,
      );
    }
    if (new Date(refreshToken.expiredAt) < new Date()) {
      throw new HttpException(
        'refresh_token 已过期',
        HttpStatus.PRECONDITION_FAILED,
      );
    }
    if (refreshToken.clientId !== client.id) {
      throw new HttpException(
        'refresh_token 与客户端不匹配',
        HttpStatus.BAD_REQUEST,
      );
    }

    const user = await this.userRepository.findOne({ id: refreshToken.userId });
    if (!user) throw new NotFoundException('用户不存在');
    if (user.status === BANNED_STATUS) {
      throw new HttpException('账号已被封禁', HttpStatus.FORBIDDEN);
    }

    // 轮换 refresh token，旧 token 立即失效，避免被重复使用
    refreshToken.revokedAt = new Date();

    return await this.issueTokenResponse({
      user,
      client,
      scopes: this.oidcService.parseScopes(refreshToken.scopes),
    });
  }

  private async issueTokenResponse(params: {
    user: User;
    client: OauthClient;
    scopes: string[];
    nonce?: string;
    authTime?: Date;
  }) {
    const accessTokenJti = randomUUID();
    const now = new Date();
    const accessTokenExpiresAt = new Date(
      now.getTime() + this.oidcService.getAccessTokenTtl() * 1000,
    );

    const accessTokenRecord = this.oauthAccessTokenRepository.create({
      id: accessTokenJti,
      userId: params.user.id,
      clientId: params.client.id,
      scopes: this.oidcService.stringifyScopes(params.scopes),
      tokenType: 'Bearer',
      createdAt: now,
      updatedAt: now,
      expiredAt: accessTokenExpiresAt,
    });

    const accessToken = await this.oidcService.signAccessToken({
      user: params.user,
      client: params.client,
      scopes: params.scopes,
      jti: accessTokenJti,
      expiresAt: accessTokenExpiresAt,
    });

    const refreshToken = this.oauthRefreshTokenRepository.create({
      id:
        'NYANCY_' +
        randomString(REFRESH_TOKEN_RANDOM_LENGTH).toLowerCase() +
        '_REFRESH_TOKEN',
      access_token_id: accessTokenJti,
      userId: params.user.id,
      clientId: params.client.id,
      scopes: this.oidcService.stringifyScopes(params.scopes),
      expiredAt: new Date(
        now.getTime() + this.oidcService.getRefreshTokenTtl() * 1000,
      ),
    });

    await this.em.persist([accessTokenRecord, refreshToken]).flush();

    const response: Record<string, any> = {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: this.oidcService.getAccessTokenTtl(),
      refresh_token: refreshToken.id,
      scope: this.oidcService.stringifyScopes(params.scopes),
    };

    if (params.scopes.includes('openid')) {
      response.id_token = await this.oidcService.signIdToken({
        user: params.user,
        client: params.client,
        scopes: params.scopes,
        nonce: params.nonce,
        authTime: params.authTime,
        accessToken,
        expiresAt: new Date(
          now.getTime() + this.oidcService.getIdTokenTtl() * 1000,
        ),
      });
    }

    await this.upsertAuthorization(params.user, params.client, params.scopes);
    return response;
  }

  private async authenticateClient(
    authorization: string,
    body: Pick<OauthBodyDto, 'client_id' | 'client_secret'>,
  ): Promise<OauthClient> {
    const basicCredentials = this.parseBasicAuth(authorization);
    const clientId = basicCredentials?.clientId ?? body.client_id;
    const clientSecret = basicCredentials?.clientSecret ?? body.client_secret;

    if (!clientId)
      throw new Oauth2HttpException('invalid_client', '请填写客户端ID');

    const client = await this.oauthClientRepository.findOne({
      id: Number(clientId),
    });
    if (!client) {
      throw new Oauth2HttpException(
        'invalid_client',
        '客户端不存在',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const authMethod =
      client.tokenEndpointAuthMethod || DEFAULT_TOKEN_ENDPOINT_AUTH_METHOD;

    // 公共客户端不使用密钥，安全性由 PKCE 保证
    if (authMethod === 'none') {
      if (clientSecret) {
        throw new Oauth2HttpException(
          'invalid_client',
          '公共客户端不应携带客户端密钥',
          HttpStatus.UNAUTHORIZED,
        );
      }
      return client;
    }

    if (
      !clientSecret ||
      !timingSafeEqualString(client.secret ?? '', clientSecret)
    ) {
      throw new Oauth2HttpException(
        'invalid_client',
        '客户端密钥错误',
        HttpStatus.UNAUTHORIZED,
      );
    }

    return client;
  }

  private parseBasicAuth(authorization?: string) {
    if (!authorization?.startsWith('Basic ')) return null;

    const decoded = Buffer.from(authorization.slice(6), 'base64').toString(
      'utf8',
    );
    const [clientId, ...secretParts] = decoded.split(':');
    return {
      clientId: Number(clientId),
      clientSecret: secretParts.join(':'),
    };
  }

  // 只接受服务端签发的 JWT access_token，并以 jti 校验数据库记录
  private async resolveAccessToken(accessToken: string) {
    let jti: string;
    try {
      const { payload } = await this.oidcService.verifyAccessToken(accessToken);
      if (payload.token_use !== 'access_token' || !payload.jti) return null;
      jti = String(payload.jti);
    } catch {
      return null;
    }

    const record = await this.oauthAccessTokenRepository.findOne({ id: jti });
    if (!record || record.revokedAt) return null;
    if (new Date(record.expiredAt) < new Date()) return null;

    return record;
  }

  private assertScopesAllowed(client: OauthClient, requestedScopes: string[]) {
    const allowedScopes = new Set(
      parseClientList(
        client.allowedScopes,
        this.oidcService.getSupportedScopes(),
      ),
    );
    const unsupportedScope = requestedScopes.find(
      (scope) => !allowedScopes.has(scope),
    );
    if (unsupportedScope) {
      throw new HttpException(
        `不支持的授权范围：${unsupportedScope}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  private async upsertAuthorization(
    user: User,
    client: OauthClient,
    scopes: string[],
  ) {
    const now = new Date();
    const existing = await this.oauthAuthorizationRepository.findOne({
      userId: user.id,
      clientId: client.id,
    });

    if (!existing) {
      const authorization = this.oauthAuthorizationRepository.create({
        userId: user.id,
        clientId: client.id,
        scopes: this.oidcService.stringifyScopes(scopes),
        createdAt: now,
        updatedAt: now,
      });
      await this.em.persist(authorization).flush();
      return authorization;
    }

    existing.scopes = this.oidcService.stringifyScopes(scopes);
    existing.updatedAt = now;
    existing.revokedAt = null;
    await this.em.flush();
    return existing;
  }
}
