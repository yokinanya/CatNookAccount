import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@mikro-orm/nestjs';
import {
  EntityManager,
  EntityRepository,
  serialize,
  wrap,
} from '@mikro-orm/core';
import { escapeWildcards, randomString } from '@/Utils';
import { OauthClient } from '@/entities/OauthClient';
import { OauthAuthCode } from '@/entities/OauthAuthCode';
import { OauthAccessToken } from '@/entities/OauthAccessToken';
import { OauthRefreshToken } from '@/entities/OauthRefreshToken';
import { OauthAuthorization } from '@/entities/OauthAuthorization';
import { OidcService } from './oidc.service';
import {
  AdminEditOauthClientDto,
  EditOauthClientDto,
  NewOauthClientDto,
  OauthAuthorizationIdDto,
  OauthClientIdDto,
} from './oauth2.dto';
import {
  DEFAULT_GRANT_TYPES,
  DEFAULT_RESPONSE_TYPES,
  DEFAULT_TOKEN_ENDPOINT_AUTH_METHOD,
  normalizeAllowedScopes,
} from './oauth2.shared';

const CLIENT_SECRET_LENGTH = 40;
const PUBLIC_CLIENT_AUTH_METHOD = 'none';

@Injectable()
export class Oauth2ClientService {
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
    private readonly em: EntityManager,
    private readonly oidcService: OidcService,
  ) {}

  // 获取应用信息（用于授权页展示）
  async clientInfo(clientId: string) {
    const client = await this.oauthClientRepository.findOne({
      id: Number(clientId),
    });
    if (!client) throw new NotFoundException('客户端不存在');

    return {
      msg: '获取成功',
      data: {
        id: client.id,
        name: client.name,
        createdAt: client.createdAt,
        logoUri: client.logoUri,
        clientUri: client.clientUri,
        allowedScopes: client.allowedScopes,
      },
    };
  }

  // 获取自己创建的 oauth2 应用
  async myClients(session: Record<string, any>) {
    const clients = await this.oauthClientRepository.find({
      userId: session['uid'],
    });

    return { msg: '获取成功', data: serialize(clients) };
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
      data: authorizations.map((authorization) => {
        const client = clientMap.get(authorization.clientId);
        return {
          ...wrap(authorization).toPOJO(),
          client: client
            ? {
                id: client.id,
                name: client.name,
                logoUri: client.logoUri,
                clientUri: client.clientUri,
              }
            : null,
        };
      }),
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
    if (!authorization) throw new NotFoundException('授权记录不存在');

    const revokedAt = new Date();
    authorization.revokedAt = revokedAt;
    await this.oauthAccessTokenRepository.nativeUpdate(
      { userId: authorization.userId, clientId: authorization.clientId, revokedAt: null },
      { revokedAt, updatedAt: revokedAt },
    );
    await this.oauthRefreshTokenRepository.nativeUpdate(
      { userId: authorization.userId, clientId: authorization.clientId, revokedAt: null },
      { revokedAt },
    );
    await this.em.flush();

    return { msg: '撤销成功' };
  }

  // 新建一个 oauth2 应用
  async createClient(session: Record<string, any>, body: NewOauthClientDto) {
    const authMethod =
      body.tokenEndpointAuthMethod || DEFAULT_TOKEN_ENDPOINT_AUTH_METHOD;
    if (authMethod === PUBLIC_CLIENT_AUTH_METHOD && body.requirePkce === false) {
      throw new HttpException(
        '公共客户端必须启用 PKCE',
        HttpStatus.BAD_REQUEST,
      );
    }

    const newClient = this.oauthClientRepository.create({
      userId: session['uid'],
      name: body.name,
      secret: randomString(CLIENT_SECRET_LENGTH),
      redirect: body.redirect,
      redirectUris: body.redirectUris || JSON.stringify([body.redirect]),
      allowedScopes: this.resolveScopes(body.allowedScopes),
      grantTypes: DEFAULT_GRANT_TYPES,
      responseTypes: DEFAULT_RESPONSE_TYPES,
      tokenEndpointAuthMethod: authMethod,
      requirePkce: body.requirePkce ?? authMethod === PUBLIC_CLIENT_AUTH_METHOD,
      logoUri: body.logoUri,
      clientUri: body.clientUri,
      contacts: body.contacts,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await this.em.persist(newClient).flush();
    return { msg: '添加成功' };
  }

  // 编辑自己的 oauth2 应用
  async editMyClient(session: Record<string, any>, body: EditOauthClientDto) {
    const client = await this.oauthClientRepository.findOne({ id: body.id });
    if (!client) throw new NotFoundException('应用不存在');
    if (client.userId !== session['uid']) throw new ForbiddenException('你无权修改该应用');

    this.applyClientUpdate(client, body);
    await this.em.flush();

    return { msg: '更新成功' };
  }

  // 删除自己的 oauth2 应用
  async delMyClient(session: Record<string, any>, body: OauthClientIdDto) {
    const client = await this.oauthClientRepository.findOne({ id: body.id });
    if (!client) throw new NotFoundException('应用不存在');
    if (client.userId !== session['uid']) throw new ForbiddenException('你无权删除该应用');

    await this.purgeClient(client.id);
    return { msg: '删除成功' };
  }

  // 获取所有 oauth2 应用
  async allClients(
    page: number,
    pageSize: number,
    sortBy: keyof OauthClient,
    sortDesc?: boolean,
    search?: string,
  ) {
    const orderBy = { [sortBy || 'id']: sortDesc ? 'DESC' : 'ASC' };

    const where: Record<string, any> = {};
    if (search) {
      const escapedSearch = escapeWildcards(search);
      where.$or = [
        { name: { $like: `%${escapedSearch}%` } },
        { redirect: { $like: `%${escapedSearch}%` } },
      ];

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
    if (totalPages !== 0 && page > totalPages) throw new BadRequestException('超出页数');

    return {
      msg: '获取成功',
      data: {
        totalCount,
        totalPages,
        clients: clients.map((client) => wrap(client).toPOJO()),
      },
    };
  }

  // 编辑指定 oauth2 应用
  async editClient(body: AdminEditOauthClientDto) {
    const client = await this.oauthClientRepository.findOne({ id: body.id });
    if (!client) throw new NotFoundException('应用不存在');

    client.userId = body.userId;
    client.secret = body.secret;
    this.applyClientUpdate(client, body);
    await this.em.flush();

    return { msg: '更新成功' };
  }

  // 删除指定的 oauth2 应用
  async deleteClient(body: OauthClientIdDto) {
    await this.purgeClient(body.id);
    return { msg: '删除成功' };
  }

  // 重置客户端密钥
  async resetSecret(session: Record<string, any>, id: number) {
    const client = await this.oauthClientRepository.findOne({ id });
    if (!client) throw new NotFoundException('应用不存在');
    if (client.userId !== session['uid']) throw new ForbiddenException('你无权修改该应用');

    client.secret = randomString(CLIENT_SECRET_LENGTH);
    await this.em.flush();

    return { msg: '更新成功' };
  }

  private resolveScopes(allowedScopes?: string) {
    return normalizeAllowedScopes(
      allowedScopes,
      this.oidcService.getSupportedScopes(),
    );
  }

  private applyClientUpdate(
    client: OauthClient,
    body: NewOauthClientDto,
  ) {
    const authMethod =
      body.tokenEndpointAuthMethod || DEFAULT_TOKEN_ENDPOINT_AUTH_METHOD;

    if (authMethod === PUBLIC_CLIENT_AUTH_METHOD && body.requirePkce === false) {
      throw new HttpException(
        '公共客户端必须启用 PKCE',
        HttpStatus.BAD_REQUEST,
      );
    }

    client.name = body.name;
    client.redirect = body.redirect;
    client.redirectUris = body.redirectUris || JSON.stringify([body.redirect]);
    client.allowedScopes = this.resolveScopes(body.allowedScopes);
    client.grantTypes = DEFAULT_GRANT_TYPES;
    client.responseTypes = DEFAULT_RESPONSE_TYPES;
    client.tokenEndpointAuthMethod = authMethod;
    client.requirePkce =
      body.requirePkce ?? authMethod === PUBLIC_CLIENT_AUTH_METHOD;
    client.logoUri = body.logoUri;
    client.clientUri = body.clientUri;
    client.contacts = body.contacts;
    client.updatedAt = new Date();
  }

  // 删除应用时一并清理它签发的授权码、令牌与授权记录
  private async purgeClient(clientId: number) {
    await this.oauthAccessTokenRepository.nativeDelete({ clientId });
    await this.oauthRefreshTokenRepository.nativeDelete({ clientId });
    await this.oauthAuthorizationRepository.nativeDelete({ clientId });
    await this.oauthAuthCodeRepository.nativeDelete({ clientId });
    await this.oauthClientRepository.nativeDelete({ id: clientId });
  }
}
