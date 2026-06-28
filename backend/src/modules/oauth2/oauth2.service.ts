import { Injectable, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { InjectRepository } from '@mikro-orm/nestjs';
import {
  EntityRepository,
  EntityManager,
  wrap,
  serialize,
} from '@mikro-orm/core';
import { escapeWildcards, randomString } from '@/Utils';
import {
  OauthBodyDto,
  NewOauthClientDto,
  EditOauthClientDto,
  AdminEditOauthClientDto,
  OauthClientIdDto,
  AuthorizeDto,
  OauthAuthorizationIdDto,
  RevokeTokenDto,
} from './oauth2.dto';
import { OauthClient } from '@/entities/OauthClient';
import { OauthAuthCode } from '@/entities/OauthAuthCode';
import { OauthAccessToken } from '@/entities/OauthAccessToken';
import { OauthRefreshToken } from '@/entities/OauthRefreshToken';
import { OauthAuthorization } from '@/entities/OauthAuthorization';
import { User } from '@/entities/User';
import { OidcService } from './oidc.service';
import { Oauth2HttpException } from './oauth2.exception';

const DEFAULT_ALLOWED_SCOPES = 'openid profile email';
const DEFAULT_GRANT_TYPES = 'authorization_code refresh_token';
const DEFAULT_RESPONSE_TYPES = 'code';
const DEFAULT_TOKEN_ENDPOINT_AUTH_METHOD = 'client_secret_basic';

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

  // 获取应用信息
  async clientInfo(clientId: string, isInternal = false) {
    // 从数据库中查询
    const o = await this.oauthClientRepository.findOne({
      id: Number(clientId),
    });

    if (!o) throw new Error('客户端不存在');

    // 删除敏感信息
    if (!isInternal) {
      return {
        msg: '获取成功',
        data: {
          id: o.id,
          name: o.name,
          createdAt: o.createdAt,
        },
      };
    }

    return {
      msg: '获取成功',
      data: serialize(o),
    };
  }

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
    if (!client) throw new Error('客户端不存在');

    if (!this.isRedirectUriAllowed(client, redirect_uri)) {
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

    // 获取用户ID
    const u = await this.userRepository.findOne({ id: session['uid'] });
    if (!u) throw new Error('用户不存在');

    // 判断该用户是否存在 code
    const ac = await this.oauthAuthCodeRepository.find({
      userId: u.id,
      clientId: client.id,
    });

    // 如果存在,则删除之前的 code
    if (ac.length > 0) {
      await this.oauthAuthCodeRepository.nativeDelete({
        userId: u.id,
        clientId: client.id,
      });
    }

    // 生成授权 Code
    const code = '0' + randomString(66).toLowerCase() + Date.now();

    try {
      const newCode = this.oauthAuthCodeRepository.create({
        id: code,
        userId: u.id,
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
      await this.em.persist(newCode).flush();
    } catch (e) {
      Logger.error(e);
      throw e;
    }

    // 返回授权code
    return {
      msg: '获取成功',
      data: {
        state,
        code,
      },
    };
  }

  // 验证code,返回token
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

    if (!this.isRedirectUriAllowed(client, body.redirect_uri)) {
      throw new Error('重定向 Url 地址错误');
    }

    const ac = await this.oauthAuthCodeRepository.findOne({ id: body.code });
    if (!ac) throw new Error('Code 不存在');
    if (ac.clientId !== client.id) throw new Error('Code 与客户端不匹配');
    if (ac.redirectUri && ac.redirectUri !== body.redirect_uri) {
      throw new Error('Code 与回调地址不匹配');
    }
    if (ac.usedAt) {
      throw new HttpException('Code 已被使用', HttpStatus.PRECONDITION_FAILED);
    }

    if (new Date(ac.expiredAt) < new Date()) {
      await this.oauthAuthCodeRepository.nativeDelete({ id: body.code });
      throw new HttpException('Code 已过期', HttpStatus.PRECONDITION_FAILED);
    }

    if (
      !this.oidcService.verifyPkce({
        codeVerifier: body.code_verifier,
        codeChallenge: ac.codeChallenge,
        codeChallengeMethod: ac.codeChallengeMethod,
      })
    ) {
      throw new HttpException('PKCE 校验失败', HttpStatus.BAD_REQUEST);
    }

    const user = await this.userRepository.findOne({ id: ac.userId });
    if (!user) throw new Error('用户不存在');

    const usedAt = new Date();
    const usedCount = await this.oauthAuthCodeRepository.nativeUpdate(
      { id: ac.id, usedAt: null },
      { usedAt },
    );
    if (usedCount === 0) {
      throw new HttpException('Code 已被使用', HttpStatus.PRECONDITION_FAILED);
    }
    ac.usedAt = usedAt;

    return await this.issueTokenResponse({
      user,
      client,
      scopes: this.oidcService.parseScopes(ac.scopes),
      nonce: ac.nonce,
      authTime: ac.authTime,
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
      return {};
    }

    return {};
  }

  // 返回用户信息
  async userInfo(authorization: string, rawClaims = false) {
    // todo: 检查Content-Type是不是application/x-www-form-urlencoded

    if (!authorization) {
      throw new Oauth2HttpException(
        'invalid_token',
        'Authorization 不能为空',
        HttpStatus.UNAUTHORIZED,
      );
    }
    // 检查 Authorization 头是否以 Bearer 开头
    const [bearer, accessToken] = authorization.split(' ');
    if (bearer !== 'Bearer' || !accessToken) {
      throw new Oauth2HttpException(
        'invalid_token',
        'Authorization 格式错误',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const act = await this.resolveAccessToken(accessToken);

    if (!act)
      throw new Oauth2HttpException(
        'invalid_token',
        'access_token 无效或已过期',
        HttpStatus.UNAUTHORIZED,
      );

    // 目标时间
    const targetTime = new Date(act.expiredAt);

    // 获取当前时间
    const currentTime = new Date();

    if (targetTime < currentTime || act.revokedAt) {
      // 过期了就删除
      await this.oauthAccessTokenRepository.nativeDelete({ id: act.id });
      throw new Oauth2HttpException(
        'invalid_token',
        'access_token 无效或已过期',
        HttpStatus.UNAUTHORIZED,
      );
    }

    // 获取用户信息
    const r = await this.userRepository.findOne({ id: act.userId });
    if (!r) throw new Error('用户不存在');

    const scopes = this.oidcService.parseScopes(act.scopes);
    if (rawClaims) {
      return this.oidcService.buildUserClaims(r, scopes);
    }

    const u = serialize(r);
    delete u.password;
    delete u.verifyToken;
    delete u.apikey;
    delete u.authDevice;
    return {
      msg: '获取成功',
      data: u,
    };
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
    if (!user) throw new Error('用户不存在');

    return await this.issueTokenResponse({
      user,
      client,
      scopes: this.oidcService.parseScopes(refreshToken.scopes),
      existingRefreshToken: refreshToken,
    });
  }

  private async issueTokenResponse(params: {
    user: User;
    client: OauthClient;
    scopes: string[];
    nonce?: string;
    authTime?: Date;
    existingRefreshToken?: OauthRefreshToken;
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

    const refreshTokenExpiresAt = new Date(
      now.getTime() + this.oidcService.getRefreshTokenTtl() * 1000,
    );
    const refreshToken =
      params.existingRefreshToken ??
      this.oauthRefreshTokenRepository.create({
        id: 'NYANCY_' + randomString(78).toLowerCase() + '_REFRESH_TOKEN',
        access_token_id: accessTokenJti,
        userId: params.user.id,
        clientId: params.client.id,
        scopes: this.oidcService.stringifyScopes(params.scopes),
        expiredAt: refreshTokenExpiresAt,
      });

    refreshToken.access_token_id = accessTokenJti;
    refreshToken.userId = params.user.id;
    refreshToken.clientId = params.client.id;
    refreshToken.scopes = this.oidcService.stringifyScopes(params.scopes);
    refreshToken.expiredAt = refreshTokenExpiresAt;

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

    await this.em.persist([accessTokenRecord, refreshToken]).flush();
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
    if (!client)
      throw new Oauth2HttpException(
        'invalid_client',
        '客户端不存在',
        HttpStatus.UNAUTHORIZED,
      );

    const authMethod = client.tokenEndpointAuthMethod || 'client_secret_basic';
    if (authMethod !== 'none' && client.secret !== clientSecret) {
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

  private async resolveAccessToken(accessToken: string) {
    let resolvedToken: OauthAccessToken | null;
    try {
      const { payload } = await this.oidcService.verifyAccessToken(accessToken);
      if (payload.token_use !== 'access_token' || !payload.jti) return null;
      resolvedToken = await this.oauthAccessTokenRepository.findOne({
        id: String(payload.jti),
      });
    } catch (e) {
      resolvedToken = await this.oauthAccessTokenRepository.findOne({
        id: accessToken,
      });
    }

    if (!resolvedToken || resolvedToken.revokedAt) return null;
    if (new Date(resolvedToken.expiredAt) < new Date()) return null;

    return resolvedToken;
  }

  private assertScopesAllowed(client: OauthClient, requestedScopes: string[]) {
    const allowedScopes = new Set(
      this.parseClientList(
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

  private isRedirectUriAllowed(client: OauthClient, redirectUri: string) {
    return this.getRedirectUris(client).includes(redirectUri);
  }

  private getRedirectUris(client: OauthClient) {
    return this.parseClientList(client.redirectUris, [client.redirect]).filter(
      Boolean,
    );
  }

  private normalizeAllowedScopes(value?: string) {
    const supportedScopes = this.oidcService.getSupportedScopes();
    const supportedScopeSet = new Set(supportedScopes);
    const scopes = this.parseClientList(value || DEFAULT_ALLOWED_SCOPES, [
      ...supportedScopes,
    ]).filter((scope) => supportedScopeSet.has(scope));

    if (supportedScopeSet.has('openid') && !scopes.includes('openid')) {
      scopes.unshift('openid');
    }

    return this.oidcService.stringifyScopes(
      scopes.length ? scopes : supportedScopes,
    );
  }

  private parseClientList(value: string, fallback: string[]) {
    if (!value) return fallback;
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
    } catch (e) {
      return value
        .split(/[\n,\s]+/)
        .map((item) => item.trim())
        .filter(Boolean);
    }
    return fallback;
  }

  private async upsertAuthorization(
    user: User,
    client: OauthClient,
    scopes: string[],
  ) {
    const now = new Date();
    let authorization = await this.oauthAuthorizationRepository.findOne({
      userId: user.id,
      clientId: client.id,
    });

    if (!authorization) {
      authorization = this.oauthAuthorizationRepository.create({
        userId: user.id,
        clientId: client.id,
        scopes: this.oidcService.stringifyScopes(scopes),
        createdAt: now,
        updatedAt: now,
      });
      await this.em.persist(authorization).flush();
      return authorization;
    }

    authorization.scopes = this.oidcService.stringifyScopes(scopes);
    authorization.updatedAt = now;
    authorization.revokedAt = null;
    await this.em.flush();
    return authorization;
  }

  /**
   * 个人用户
   */
  // 获取自己创建的oauth2应用
  async myClients(session: Record<string, any>) {
    // 根据id查找应用
    const c = await this.oauthClientRepository.find({ userId: session['uid'] });

    return {
      msg: '获取成功',
      // data: c.map((client) => wrap(client).toPOJO()),
      data: serialize(c),
    };
  }

  async myAuthorizations(session: Record<string, any>) {
    const authorizations = await this.oauthAuthorizationRepository.find(
      { userId: session['uid'], revokedAt: null },
      { orderBy: { updatedAt: 'DESC' } },
    );
    const clientIds = authorizations.map((item) => item.clientId);
    const clients = clientIds.length
      ? await this.oauthClientRepository.find({ id: { $in: clientIds } })
      : [];
    const clientMap = new Map(clients.map((client) => [client.id, client]));

    return {
      msg: '获取成功',
      data: authorizations.map((authorization) => ({
        ...wrap(authorization).toPOJO(),
        client: clientMap.get(authorization.clientId)
          ? {
              id: clientMap.get(authorization.clientId).id,
              name: clientMap.get(authorization.clientId).name,
              logoUri: clientMap.get(authorization.clientId).logoUri,
              clientUri: clientMap.get(authorization.clientId).clientUri,
            }
          : null,
      })),
    };
  }

  async revokeMyAuthorization(
    session: Record<string, any>,
    body: OauthAuthorizationIdDto,
  ) {
    const authorization = await this.oauthAuthorizationRepository.findOne({
      id: body.id,
      userId: session['uid'],
    });
    if (!authorization) throw new Error('授权记录不存在');

    authorization.revokedAt = new Date();
    await this.oauthAccessTokenRepository.nativeUpdate(
      {
        userId: authorization.userId,
        clientId: authorization.clientId,
        revokedAt: null,
      },
      {
        revokedAt: authorization.revokedAt,
        updatedAt: authorization.revokedAt,
      },
    );
    await this.oauthRefreshTokenRepository.nativeUpdate(
      {
        userId: authorization.userId,
        clientId: authorization.clientId,
        revokedAt: null,
      },
      { revokedAt: authorization.revokedAt },
    );
    await this.em.flush();

    return {
      msg: '撤销成功',
    };
  }

  // 新建一个oauth2应用
  async createClient(session: Record<string, any>, body: NewOauthClientDto) {
    // // 检查表单是否为空
    // if (!body.name)
    //   throw new HttpException('请填写应用名', HttpStatus.EXPECTATION_FAILED);
    // if (body.name.length > 32)
    //   throw new HttpException('应用名过长！', HttpStatus.EXPECTATION_FAILED);
    // if (!body.redirect)
    //   throw new HttpException('请填写回调Url', HttpStatus.EXPECTATION_FAILED);
    // if (body.redirect.length > 2333)
    //   throw new HttpException(
    //     '重定向地址过长！',
    //     HttpStatus.EXPECTATION_FAILED,
    //   );

    // 验证数据安全性
    // await isSafeData(body);

    // 获取用户ID
    const uid = session['uid'];

    try {
      const newClient = this.oauthClientRepository.create({
        userId: uid,
        name: body.name,
        secret: randomString(40),
        redirect: body.redirect,
        redirectUris: body.redirectUris || JSON.stringify([body.redirect]),
        allowedScopes: this.normalizeAllowedScopes(body.allowedScopes),
        grantTypes: DEFAULT_GRANT_TYPES,
        responseTypes: DEFAULT_RESPONSE_TYPES,
        tokenEndpointAuthMethod: DEFAULT_TOKEN_ENDPOINT_AUTH_METHOD,
        requirePkce: body.requirePkce ?? false,
        logoUri: body.logoUri,
        clientUri: body.clientUri,
        contacts: body.contacts,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await this.em.persist(newClient).flush();
    } catch (e) {
      throw e;
    }

    return {
      msg: '添加成功',
    };
  }

  // 编辑自己的oauth2应用
  async editMyClient(session: Record<string, any>, body: EditOauthClientDto) {
    // // 检查表单是否为空
    // if (!body.id)
    //   throw new HttpException('ID 不能为空', HttpStatus.EXPECTATION_FAILED);
    // if (String(body.id).length > 10)
    //   throw new HttpException('ID 过长！', HttpStatus.EXPECTATION_FAILED);
    // if (!body.name)
    //   throw new HttpException('请填写应用名', HttpStatus.EXPECTATION_FAILED);
    // if (body.name.length > 32)
    //   throw new HttpException('应用名过长！', HttpStatus.EXPECTATION_FAILED);

    // if (!body.redirect)
    //   throw new HttpException('请填写回调Url', HttpStatus.EXPECTATION_FAILED);
    // if (body.redirect.length > 2333)
    //   throw new HttpException(
    //     '重定向地址过长！',
    //     HttpStatus.EXPECTATION_FAILED,
    //   );

    // // 验证数据安全性
    // await isSafeData(body);

    // 获取用户ID
    const uid = session['uid'];

    // 检查body的id是否为该用户所拥有的
    const client = await this.oauthClientRepository.findOne({ id: body.id });

    if (!client) throw new Error('应用不存在');
    if (client.userId !== uid) throw new Error('你无权修改该应用');

    client.name = body.name;
    client.redirect = body.redirect;
    client.redirectUris = body.redirectUris || JSON.stringify([body.redirect]);
    client.allowedScopes = this.normalizeAllowedScopes(body.allowedScopes);
    client.grantTypes = DEFAULT_GRANT_TYPES;
    client.responseTypes = DEFAULT_RESPONSE_TYPES;
    client.tokenEndpointAuthMethod = DEFAULT_TOKEN_ENDPOINT_AUTH_METHOD;
    client.requirePkce = body.requirePkce ?? false;
    client.logoUri = body.logoUri;
    client.clientUri = body.clientUri;
    client.contacts = body.contacts;
    client.updatedAt = new Date();

    await this.em.flush();

    return {
      msg: '更新成功',
    };
  }

  // 删除自己的oauth2应用
  async delMyClient(session: Record<string, any>, body: OauthClientIdDto) {
    // 检查表单是否为空
    // if (!body.id)
    //   throw new HttpException('ID 不能为空', HttpStatus.EXPECTATION_FAILED);

    // 验证数据安全性
    // await isSafeData(body);

    // 获取用户ID
    const uid = session['uid'];

    // 检查body的id是否为该用户所拥有的
    const client = await this.oauthClientRepository.findOne({ id: body.id });

    if (!client) throw new Error('应用不存在');
    if (client.userId !== uid) throw new Error('你无权删除该应用');

    await this.oauthClientRepository.nativeDelete({ id: body.id });

    return {
      msg: '删除成功',
    };
  }

  /**
   * 管理员接口
   */
  // 获取所有oauth2应用
  async allClients(
    page: number,
    pageSize: number,
    sortBy: keyof OauthClient,
    sortDesc?: boolean,
    search?: string,
  ) {
    // const { page, pageSize } = validateSearchQuery(page_, pageSize_);

    if (pageSize == -1) {
      const [clients, count] = await this.oauthClientRepository.findAndCount(
        {},
      );
      return {
        msg: '获取成功',
        data: {
          totalCount: count,
          totalPages: 1,
          users: clients.map((client) => wrap(client).toPOJO()),
        },
      };
    }

    // 排序方式
    const orderBy = { [sortBy || 'id']: sortDesc ? 'DESC' : 'ASC' };

    // 构建搜索条件
    const where: any = {};
    if (search) {
      const escapedSearch = escapeWildcards(search);
      where.$or = [
        { name: { $like: `%${escapedSearch}%` } },
        { secret: { $like: `%${escapedSearch}%` } },
        { redirect: { $like: `%${escapedSearch}%` } },
      ];

      // 如果搜索内容是数字，添加id和userId搜索
      if (!isNaN(Number(search))) {
        where.$or.push({ id: Number(search) });
        where.$or.push({ userId: Number(search) });
      }
    }

    const [clients, totalCount] = await this.oauthClientRepository.findAndCount(
      where,
      {
        orderBy: orderBy as any,
        limit: pageSize,
        offset: (page - 1) * pageSize,
      },
    );

    const totalPages = Math.ceil(totalCount / pageSize);

    if (totalPages !== 0 && page > totalPages) throw new Error('超出页数');

    return {
      msg: '获取成功',
      data: {
        totalCount: totalCount,
        totalPages: totalPages,
        clients: clients.map((client) => wrap(client).toPOJO()),
      },
    };
  }

  // 编辑指定oauth2应用
  async editClient(body: AdminEditOauthClientDto) {
    // if (objIsEmpty(body))
    //   throw new HttpException('请填写表单完整', HttpStatus.EXPECTATION_FAILED);

    const client = await this.oauthClientRepository.findOne({ id: body.id });
    if (!client) throw new Error('应用不存在');

    client.userId = body.userId;
    client.name = body.name;
    client.secret = body.secret;
    client.redirect = body.redirect;
    client.redirectUris = body.redirectUris || JSON.stringify([body.redirect]);
    client.allowedScopes = this.normalizeAllowedScopes(body.allowedScopes);
    client.grantTypes = DEFAULT_GRANT_TYPES;
    client.responseTypes = DEFAULT_RESPONSE_TYPES;
    client.tokenEndpointAuthMethod = DEFAULT_TOKEN_ENDPOINT_AUTH_METHOD;
    client.requirePkce = body.requirePkce ?? false;
    client.logoUri = body.logoUri;
    client.clientUri = body.clientUri;
    client.contacts = body.contacts;
    client.updatedAt = new Date();

    await this.em.flush();

    return {
      msg: '更新成功',
    };
  }

  // 删除指定的oauth2应用
  async deleteClient(body: OauthClientIdDto) {
    // 检查表单是否为空
    // if (!body.id)
    //   throw new HttpException('ID 不能为空', HttpStatus.EXPECTATION_FAILED);

    await this.oauthClientRepository.nativeDelete({ id: body.id });

    return {
      msg: '删除成功',
    };
  }

  // 重置客户端密钥
  async resetSecret(session: Record<string, any>, id: number) {
    // 获取用户ID
    const uid = session['uid'];

    // 检查id是否为该用户所拥有的
    const client = await this.oauthClientRepository.findOne({ id });

    if (!client) throw new Error('应用不存在');
    if (client.userId !== uid) throw new Error('你无权修改该应用');

    client.secret = randomString(40);
    await this.em.flush();

    return {
      msg: '更新成功',
    };
  }
}
