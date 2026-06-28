import { ERR_UNSUPPORTED_DATA_TYPE } from '@/types/const';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsString,
  IsOptional,
  IsIn,
  MaxLength,
  Max,
  IsBoolean,
} from 'class-validator';
import { OauthClient } from '@/entities/OauthClient';
import { IntersectionType } from '@nestjs/mapped-types';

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
  client_secret?: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  redirect_uri?: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  code?: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  code_verifier?: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  refresh_token?: string;
}

export class OauthClientIdDto {
  @IsNotEmpty({ message: 'ID 不能为空' })
  // TODO: 动态限制个数
  @Max(999999999, { message: 'ID 过长！' })
  @IsInt({ message: ERR_UNSUPPORTED_DATA_TYPE })
  id: number;
}

export class OauthAuthorizationIdDto {
  @IsNotEmpty({ message: 'ID 不能为空' })
  @Max(999999999, { message: 'ID 过长！' })
  @IsInt({ message: ERR_UNSUPPORTED_DATA_TYPE })
  id: number;
}

export class RevokeTokenDto {
  @IsNotEmpty({ message: 'token 不能为空' })
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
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
  redirect: string;

  @IsOptional()
  @MaxLength(4000, { message: '回调地址过长！' })
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  redirectUris?: string;

  @IsOptional()
  @MaxLength(1000, { message: '授权范围过长！' })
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
  @Transform(({ value }) => value === true || value === 'true')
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
  secret: string;

  @IsNotEmpty({ message: '请填写所属用户ID' })
  @IsInt({ message: ERR_UNSUPPORTED_DATA_TYPE })
  userId: number;
}

export class AuthorizeDto {
  @IsNotEmpty({ message: '请填写客户端ID' })
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  client_id: string;

  @IsNotEmpty({ message: '请填写回调地址' })
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  redirect_uri: string;

  @IsNotEmpty({ message: '不支持的响应类型' })
  @IsString({
    message: ERR_UNSUPPORTED_DATA_TYPE,
  })
  @IsIn(['code'], { message: '不支持的响应类型' })
  response_type: string;

  // TODO: test 允许为空，但如果有值则必须是字符串
  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  scope: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  state: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  nonce?: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  prompt?: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  login_hint?: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  max_age?: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  display?: string;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  code_challenge?: string;

  @IsOptional()
  @IsIn(['S256'])
  code_challenge_method?: string;
}

export class GetClientsDto {
  @IsNotEmpty()
  @IsInt({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @Type(() => Number)
  page: number = 1;

  @IsNotEmpty()
  @IsInt({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @Type(() => Number)
  pageSize: number = 10;

  @IsOptional()
  @IsIn([
    'id',
    'userId',
    'name',
    'secret',
    'redirect',
    'createdAt',
    'updatedAt',
  ])
  sortBy?: keyof OauthClient;

  @IsOptional()
  @IsBoolean({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @Transform(({ value }) => value === true || value === 'true')
  sortDesc: boolean = false;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  search?: string;
}
