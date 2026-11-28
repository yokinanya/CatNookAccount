import { ERR_UNSUPPORTED_DATA_TYPE } from '@/types/const';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsString,
  IsOptional,
  IsIn,
  IsPositive,
  MaxLength,
  Max,
  Min,
  IsBoolean,
} from 'class-validator';
import { OauthClient } from '@/entities/OauthClient';
import { IntersectionType } from '@nestjs/mapped-types';
import { IsRedirectUri, IsRedirectUriList } from './oauth2.validator';

export const MAX_PAGE_SIZE = 100;
export const MAX_PAGE_NUMBER = 100_000;

const MAX_CLIENT_ID = 999_999_999;
const MAX_OAUTH_STATE_LENGTH = 2048;
const MAX_SCOPE_LENGTH = 1000;
const MAX_NONCE_LENGTH = 512;
const MAX_CODE_CHALLENGE_LENGTH = 128;

const toBoolean = ({ value }: { value: unknown }) =>
  value === true || value === 'true';

export class OauthBodyDto {
  @IsNotEmpty({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @IsIn(['authorization_code', 'refresh_token'])
  grant_type: string;

  @IsOptional()
  @IsInt({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @Type(() => Number)
  client_id?: number;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @MaxLength(256)
  client_secret?: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @MaxLength(2333)
  redirect_uri?: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @MaxLength(100)
  code?: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @MaxLength(MAX_CODE_CHALLENGE_LENGTH)
  code_verifier?: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @MaxLength(100)
  refresh_token?: string;
}

export class OauthClientIdDto {
  @IsNotEmpty({ message: 'ID 不能为空' })
  @IsInt({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @IsPositive({ message: 'ID 不合法' })
  @Max(MAX_CLIENT_ID, { message: 'ID 过长！' })
  id: number;
}

export class OauthAuthorizationIdDto {
  @IsNotEmpty({ message: 'ID 不能为空' })
  @IsInt({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @IsPositive({ message: 'ID 不合法' })
  @Max(MAX_CLIENT_ID, { message: 'ID 过长！' })
  id: number;
}

export class RevokeTokenDto {
  @IsNotEmpty({ message: 'token 不能为空' })
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @MaxLength(2048)
  token: string;

  @IsOptional()
  @IsIn(['access_token', 'refresh_token'])
  token_type_hint?: string;

  @IsOptional()
  @IsInt({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @Type(() => Number)
  client_id?: number;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @MaxLength(256)
  client_secret?: string;
}

export class NewOauthClientDto {
  @IsNotEmpty({ message: '请填写应用名' })
  @MaxLength(32, { message: '应用名过长！' })
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  name: string;

  @IsNotEmpty({ message: '请填写回调地址' })
  @MaxLength(2333, { message: '回调地址过长！' })
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @IsRedirectUri({ message: '回调地址必须是 https，或本机 http 地址' })
  redirect: string;

  @IsOptional()
  @MaxLength(4000, { message: '回调地址过长！' })
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @IsRedirectUriList({ message: '回调地址列表不合法' })
  redirectUris?: string;

  @IsOptional()
  @MaxLength(MAX_SCOPE_LENGTH, { message: '授权范围过长！' })
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  allowedScopes?: string;

  @IsOptional()
  @MaxLength(255, { message: '授权类型过长！' })
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  grantTypes?: string;

  @IsOptional()
  @MaxLength(255, { message: '响应类型过长！' })
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  responseTypes?: string;

  @IsOptional()
  @IsIn(['client_secret_basic', 'client_secret_post', 'none'])
  tokenEndpointAuthMethod?: string;

  @IsOptional()
  @IsBoolean({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @Transform(toBoolean)
  requirePkce?: boolean;

  @IsOptional()
  @MaxLength(1000, { message: '图标地址过长！' })
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  logoUri?: string;

  @IsOptional()
  @MaxLength(1000, { message: '主页地址过长！' })
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  clientUri?: string;

  @IsOptional()
  @MaxLength(1000, { message: '联系人信息过长！' })
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  contacts?: string;
}

export class EditOauthClientDto extends IntersectionType(
  OauthClientIdDto,
  NewOauthClientDto,
) {}

export class AdminEditOauthClientDto extends EditOauthClientDto {
  @IsNotEmpty({ message: '请填写客户端密钥' })
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @MaxLength(256)
  secret: string;

  @IsNotEmpty({ message: '请填写所属用户ID' })
  @IsInt({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @IsPositive({ message: '所属用户ID 不合法' })
  userId: number;
}

export class AuthorizeDto {
  @IsNotEmpty({ message: '请填写客户端ID' })
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @MaxLength(20)
  client_id: string;

  @IsNotEmpty({ message: '请填写回调地址' })
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @MaxLength(2333)
  redirect_uri: string;

  @IsNotEmpty({ message: '不支持的响应类型' })
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @IsIn(['code'], { message: '不支持的响应类型' })
  response_type: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @MaxLength(MAX_SCOPE_LENGTH)
  scope?: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @MaxLength(MAX_OAUTH_STATE_LENGTH)
  state?: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @MaxLength(MAX_NONCE_LENGTH)
  nonce?: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @MaxLength(256)
  prompt?: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @MaxLength(256)
  login_hint?: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @MaxLength(64)
  max_age?: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @MaxLength(64)
  display?: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @MaxLength(MAX_CODE_CHALLENGE_LENGTH)
  code_challenge?: string;

  @IsOptional()
  @IsIn(['S256'])
  code_challenge_method?: string;
}

export class GetClientsDto {
  @IsOptional()
  @IsInt({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @Min(1)
  @Max(MAX_PAGE_NUMBER)
  @Type(() => Number)
  page: number = 1;

  @IsOptional()
  @IsInt({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  @Type(() => Number)
  pageSize: number = 10;

  @IsOptional()
  @IsIn([
    'id',
    'userId',
    'name',
    'redirect',
    'createdAt',
    'updatedAt',
  ])
  sortBy?: keyof OauthClient;

  @IsOptional()
  @IsBoolean({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @Transform(toBoolean)
  sortDesc: boolean = false;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @MaxLength(256)
  search?: string;
}
