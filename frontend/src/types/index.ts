import type { PublicKeyCredentialCreationOptionsJSON } from '@simplewebauthn/types'

export interface LoginForm {
  username: string
  password: string
}

export interface RegForm extends LoginForm {
  code: string
  email: string
}

export interface NyaResponse {
  code: number
  msg: string
  time: string
  data: any
}

export enum UserStatus {
  BANNED = -1,
  NORMAL
}

export interface UserInfo {
  id: number
  username: string
  password?: string
  status: UserStatus
  role: string
  email: string
  regTime: string
  apikey?: string | null
  verifyToken?: string

  // 管理员获取到的是 string
  authDevice?: {
    credentialID: string
  }[]
}

export interface UserInfoRes extends NyaResponse {
  data: UserInfo
}

export interface UserListRes extends NyaResponse {
  data: {
    totalCount: number
    totalPages: number
    users: UserInfo[]
  }
}

export interface PublicKeyORes extends NyaResponse {
  data: PublicKeyCredentialCreationOptionsJSON
}

export interface NewOauthClient {
  name: string
  redirect: string
  redirectUris?: string
  allowedScopes?: string
  grantTypes?: string
  responseTypes?: string
  tokenEndpointAuthMethod?: 'client_secret_basic' | 'client_secret_post' | 'none'
  requirePkce?: boolean
  logoUri?: string
  clientUri?: string
  contacts?: string
}

export interface EditOauthClient extends NewOauthClient {
  id: number
}

export interface AdminEditOauthClient extends EditOauthClient {
  secret: string
}

export interface OAuth2ClientInfo extends NewOauthClient {
  id: number
  userId: number
  secret: string
  createdAt: Date
  updatedAt: Date
}

export interface OAuth2ClientInfoRes extends NyaResponse {
  data: OAuth2ClientInfo[]
}

export interface OAuth2ClientLowInfoRes extends NyaResponse {
  data: {
    id: number
    createdAt: string
    name: string
    logoUri?: string
    clientUri?: string
    allowedScopes?: string
  }
}

export interface OAuth2AuthorizeParams {
  client_id: string
  state?: string
  redirect_uri: string
  scope?: string
  nonce?: string
  code_challenge?: string
  code_challenge_method?: string
}

export interface OAuth2StateRes extends NyaResponse {
  data: {
    state: string
    code: string
  }
}

export interface OAuth2AppsRes extends NyaResponse {
  data: {
    totalCount: number
    totalPages: number
    clients: OAuth2ClientInfo[]
  }
}

export interface OidcProviderMetadata {
  issuer: string
  authorization_endpoint: string
  token_endpoint: string
  userinfo_endpoint: string
  jwks_uri: string
}

export interface OAuth2AuthorizationInfo {
  id: number
  userId: number
  clientId: number
  scopes?: string
  createdAt?: Date
  updatedAt?: Date
  revokedAt?: Date
  client?: {
    id: number
    name: string
    logoUri?: string
    clientUri?: string
  } | null
}

export interface OAuth2AuthorizationInfoRes extends NyaResponse {
  data: OAuth2AuthorizationInfo[]
}

export interface StatisticRes extends NyaResponse {
  data: {
    oauth_clients: string
    user: string
    dailyRegStatistics: {
      date: string[]
      count: number[]
    }
  }
}

export interface SiteOptions {
  id: number
  note: string
  optionName: string
  value: string
  updatedAt: Date
}

export interface SiteOptionsRes extends NyaResponse {
  data: SiteOptions[]
}

export interface LoginIP {
  id: number
  uid: number
  ip: string
  location: string
  device: string
  time: Date
}

export interface LoginIPRes extends NyaResponse {
  data: {
    totalCount: number
    totalPages: number
    records: LoginIP[]
  }
}

export type SortItem = {
  key: string
  order?: boolean | 'asc' | 'desc'
}
