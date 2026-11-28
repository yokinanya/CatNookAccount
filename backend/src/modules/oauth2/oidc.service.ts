import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import {
  calculateJwkThumbprint,
  exportJWK,
  generateKeyPair,
  importJWK,
  JWTPayload,
  jwtVerify,
  KeyLike,
  SignJWT,
} from 'jose';
import AppConfig from '@/services/config';
import { User } from '@/entities/User';
import { OauthClient } from '@/entities/OauthClient';
import { GLOBAL_PREFIX } from '@/types/const';

type Jwk = Record<string, any>;

const PRIVATE_JWK_FIELDS = ['d', 'p', 'q', 'dp', 'dq', 'qi', 'oth'];

interface OidcKeySet {
  kid: string;
  privateKey: KeyLike;
  publicKey: KeyLike;
  publicJwk: Jwk;
}

@Injectable()
export class OidcService {
  private readonly logger = new Logger(OidcService.name);
  private readonly oidcConfig = AppConfig.oidc ?? ({} as typeof AppConfig.oidc);
  private keySetPromise?: Promise<OidcKeySet>;

  getIssuer() {
    const configuredIssuer =
      this.oidcConfig.issuer ||
      this.oidcConfig.publicBaseUrl ||
      `http://localhost:${AppConfig.httpPort}`;

    return configuredIssuer.replace(/\/$/, '');
  }

  getAccessTokenTtl() {
    return Number(this.oidcConfig.accessTokenTtl || 60 * 60);
  }

  getIdTokenTtl() {
    return Number(this.oidcConfig.idTokenTtl || 10 * 60);
  }

  getRefreshTokenTtl() {
    return Number(this.oidcConfig.refreshTokenTtl || 60 * 60 * 24 * 30);
  }

  getAuthorizationCodeTtl() {
    return Number(this.oidcConfig.authorizationCodeTtl || 60 * 3);
  }

  getSupportedScopes() {
    return this.oidcConfig.supportedScopes?.length
      ? this.oidcConfig.supportedScopes
      : ['openid', 'profile', 'email'];
  }

  parseScopes(scope?: string) {
    return Array.from(
      new Set(
        (scope || '')
          .split(/\s+/)
          .map((item) => item.trim())
          .filter(Boolean),
      ),
    );
  }

  stringifyScopes(scopes: string[]) {
    return Array.from(new Set(scopes)).join(' ');
  }

  getProviderMetadata() {
    const issuer = this.getIssuer();
    const apiBaseUrl = `${issuer}/${GLOBAL_PREFIX}`;

    return {
      issuer,
      authorization_endpoint:
        this.oidcConfig.authorizationEndpoint || `${issuer}/oauth2/authorize`,
      token_endpoint: `${apiBaseUrl}/oauth2/token`,
      userinfo_endpoint: `${apiBaseUrl}/oauth2/userinfo`,
      jwks_uri: `${issuer}/.well-known/jwks.json`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      subject_types_supported: ['public'],
      id_token_signing_alg_values_supported: [this.getSigningAlg()],
      token_endpoint_auth_methods_supported: [
        'client_secret_basic',
        'client_secret_post',
        'none',
      ],
      scopes_supported: this.getSupportedScopes(),
      claims_supported: [
        'sub',
        'name',
        'preferred_username',
        'profile',
        'email',
        'email_verified',
        'updated_at',
        'auth_time',
      ],
      code_challenge_methods_supported: ['S256'],
    };
  }

  async getJwks() {
    const keySet = await this.getKeySet();
    return {
      keys: [keySet.publicJwk],
    };
  }

  async signAccessToken(params: {
    user: User;
    client: OauthClient;
    scopes: string[];
    jti: string;
    expiresAt: Date;
  }) {
    const keySet = await this.getKeySet();
    const scope = this.stringifyScopes(params.scopes);

    return await new SignJWT({
      client_id: String(params.client.id),
      scope,
      token_use: 'access_token',
    })
      .setProtectedHeader({ alg: this.getSigningAlg(), kid: keySet.kid })
      .setIssuedAt()
      .setIssuer(this.getIssuer())
      .setSubject(this.getSubject(params.user))
      .setAudience(String(params.client.id))
      .setJti(params.jti)
      .setExpirationTime(Math.floor(params.expiresAt.getTime() / 1000))
      .sign(keySet.privateKey);
  }

  async signIdToken(params: {
    user: User;
    client: OauthClient;
    scopes: string[];
    nonce?: string;
    authTime?: Date;
    accessToken?: string;
    expiresAt: Date;
  }) {
    const keySet = await this.getKeySet();
    const payload: JWTPayload = {
      token_use: 'id_token',
      ...this.buildUserClaims(params.user, params.scopes),
    };

    if (params.nonce) payload.nonce = params.nonce;
    if (params.authTime) {
      payload.auth_time = Math.floor(params.authTime.getTime() / 1000);
    }
    if (params.accessToken) {
      payload.at_hash = this.calculateAccessTokenHash(params.accessToken);
    }

    return await new SignJWT(payload)
      .setProtectedHeader({ alg: this.getSigningAlg(), kid: keySet.kid })
      .setIssuedAt()
      .setIssuer(this.getIssuer())
      .setSubject(this.getSubject(params.user))
      .setAudience(String(params.client.id))
      .setExpirationTime(Math.floor(params.expiresAt.getTime() / 1000))
      .sign(keySet.privateKey);
  }

  async verifyAccessToken(accessToken: string) {
    const keySet = await this.getKeySet();
    return await jwtVerify(accessToken, keySet.publicKey, {
      issuer: this.getIssuer(),
    });
  }

  buildUserClaims(user: User, scopes: string[]) {
    const scopeSet = new Set(scopes);
    const claims: Record<string, any> = {
      sub: this.getSubject(user),
    };

    if (scopeSet.has('profile')) {
      claims.name = user.username;
      claims.preferred_username = user.username;
      claims.profile = this.getIssuer() + `/user/${user.id}`;
      if (user.regTime) claims.updated_at = this.parseRegTime(user.regTime);
    }

    if (scopeSet.has('email')) {
      claims.email = user.email;
      claims.email_verified = Boolean(user.email && !user.verifyToken);
    }

    return claims;
  }

  getSubject(user: User) {
    return String(user.id);
  }

  verifyPkce(params: {
    codeVerifier?: string;
    codeChallenge?: string;
    codeChallengeMethod?: string;
  }) {
    if (!params.codeChallenge) return true;
    if (!params.codeVerifier) return false;

    if (params.codeChallengeMethod !== 'S256') return false;

    const challenge = createHash('sha256')
      .update(params.codeVerifier)
      .digest('base64url');
    return challenge === params.codeChallenge;
  }

  private async getKeySet() {
    if (!this.keySetPromise) {
      this.keySetPromise = this.createKeySet();
    }
    return await this.keySetPromise;
  }

  private async createKeySet(): Promise<OidcKeySet> {
    const alg = this.getSigningAlg();
    const privateJwk = this.oidcConfig.privateJwk as Jwk | null;

    if (privateJwk) {
      const privateKey = (await importJWK(privateJwk, alg)) as KeyLike;
      const publicJwk = this.toPublicJwk(privateJwk);
      const publicKey = (await importJWK(publicJwk, alg)) as KeyLike;
      const kid =
        this.oidcConfig.jwksKeyId ||
        privateJwk.kid ||
        (await calculateJwkThumbprint(publicJwk));
      return {
        kid,
        privateKey,
        publicKey,
        publicJwk: this.decoratePublicJwk(publicJwk, kid, alg),
      };
    }

    this.logger.warn(
      'OIDC 未配置 privateJwk，正在生成临时签名密钥，重启后 JWT 会失效',
    );
    const { privateKey, publicKey } = await generateKeyPair(alg, {
      extractable: true,
    });
    const publicJwk = await exportJWK(publicKey);
    const kid =
      this.oidcConfig.jwksKeyId || (await calculateJwkThumbprint(publicJwk));

    return {
      kid,
      privateKey,
      publicKey,
      publicJwk: this.decoratePublicJwk(publicJwk, kid, alg),
    };
  }

  private getSigningAlg() {
    return this.oidcConfig.signingAlg || 'RS256';
  }

  private toPublicJwk(privateJwk: Jwk) {
    const publicJwk = { ...privateJwk };
    for (const field of PRIVATE_JWK_FIELDS) {
      delete publicJwk[field];
    }
    return publicJwk;
  }

  private decoratePublicJwk(jwk: Jwk, kid: string, alg: string) {
    return {
      ...jwk,
      kid,
      alg,
      use: 'sig',
    };
  }

  private calculateAccessTokenHash(accessToken: string) {
    const hash = createHash('sha256').update(accessToken).digest();
    return hash.subarray(0, hash.length / 2).toString('base64url');
  }

  private parseRegTime(regTime: string) {
    const time = new Date(regTime).getTime();
    return Number.isNaN(time) ? undefined : Math.floor(time / 1000);
  }
}
