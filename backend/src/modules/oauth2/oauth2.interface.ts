export interface OauthClientInfo {
  name: string;
  redirect: string;
  id: number;
  userId: number;
  secret: string;
  redirectUris?: string;
  allowedScopes?: string;
  grantTypes?: string;
  responseTypes?: string;
  tokenEndpointAuthMethod?: string;
  requirePkce?: boolean;
  logoUri?: string;
  clientUri?: string;
  contacts?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface CodeInfo {
  id: number;
  userId: number;
  clientId: string;
  scopes: any;
  redirectUri?: string;
  nonce?: string;
  codeChallenge?: string;
  codeChallengeMethod?: string;
  authTime?: Date;
  usedAt?: Date;
  expiredAt: Date;
}

export interface AccessTokenInfo {
  id: string;
  userId: number;
  clientId: number;
  scopes: null;
  tokenType?: string;
  revokedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  expiredAt: Date;
}

export interface RefreshTokenInfo {
  id: string;
  access_token_id: string;
  userId?: number;
  clientId?: number;
  scopes?: string;
  revokedAt?: Date;
  expiredAt: Date;
}

export interface AuthorizationInfo {
  id: number;
  userId: number;
  clientId: number;
  scopes?: string;
  createdAt?: Date;
  updatedAt?: Date;
  revokedAt?: Date;
}
