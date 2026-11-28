import { ERR_UNSUPPORTED_DATA_TYPE } from '@/types/const';
import { Type, Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  IsIn,
  IsInt,
  IsBoolean,
  IsNotEmpty,
  IsEmail,
  IsPositive,
  ValidateNested,
  Matches,
  Max,
  Min,
  MinLength,
  MaxLength,
  IsObject,
} from 'class-validator';
import { User } from '@/entities/User';
import type { RegistrationResponseJSON } from '@simplewebauthn/types';
import { PWD_REG, UNAME_REG } from '@/modules/auth/auth.dto';

export const MAX_PAGE_SIZE = 100;
export const MAX_PAGE_NUMBER = 100_000;

const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 20;

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const toBoolean = ({ value }: { value: unknown }) =>
  value === 'true' || value === true;

export class UserListDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_NUMBER)
  @Type(() => Number)
  page: number = 1;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  @Type(() => Number)
  pageSize: number = 10;

  @IsOptional()
  @IsIn([
    'id',
    'username',
    'status',
    'role',
    'email',
    'regTime',
    'apikey',
    'authDevice',
  ])
  sortBy?: keyof User;

  @IsOptional()
  @IsBoolean({ message: ERR_UNSUPPORTED_DATA_TYPE })
  @Transform(toBoolean)
  sortDesc: boolean = false;

  @IsOptional()
  @IsString({ message: ERR_UNSUPPORTED_DATA_TYPE })
  search?: string;
}

export class UpdateNameDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @Matches(UNAME_REG, { message: '用户名不符合规范' })
  username: string;
}

export class UpdateEmailDto {
  @Transform(trimString)
  @IsEmail()
  email: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  code: string;
}

class PasswordPair {
  @IsString()
  @IsNotEmpty()
  old: string;

  @Transform(trimString)
  @IsString()
  @Matches(PWD_REG, { message: '密码不符合规范' })
  @MinLength(MIN_PASSWORD_LENGTH)
  @MaxLength(MAX_PASSWORD_LENGTH)
  new: string;
}

export class UpdatePasswordDto {
  @ValidateNested()
  @Type(() => PasswordPair)
  password: PasswordPair;
}

export class UpdateApikeyDto {
  @IsString()
  @IsIn(['true', 'false'])
  apikey: string;
}

export class DeleteWanDto {
  @IsString()
  @IsNotEmpty()
  credentialID: string;
}

export class LoginLogDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_NUMBER)
  @Type(() => Number)
  page: number = 1;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  @Type(() => Number)
  pageSize: number = 10;

  @IsOptional()
  @IsIn(['id', 'ip', 'location', 'device', 'time'])
  sortBy?: string;

  @IsOptional()
  @IsBoolean()
  @Transform(toBoolean)
  sortDesc: boolean = false;

  @IsOptional()
  @IsString()
  search?: string;
}

export class UpdateUserAdminDto {
  @IsInt()
  @IsPositive()
  id: number;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @Matches(UNAME_REG, { message: '用户名不符合规范' })
  username: string;

  @IsOptional()
  @IsString()
  password?: string;

  @Transform(trimString)
  @IsEmail()
  email: string;

  @IsInt()
  status: number;

  @IsIn(['default', 'admin'])
  role: string;

  @IsOptional()
  @IsString()
  apikey?: string;
}

export class DeleteUserAdminDto {
  @IsInt()
  @IsPositive()
  id: number;
}

export class VerifyRegistrationDto implements RegistrationResponseJSON {
  @IsString()
  id: string;

  @IsString()
  rawId: string;

  @IsObject()
  response: any;

  @IsOptional()
  @IsString()
  authenticatorAttachment?: 'cross-platform' | 'platform';

  @IsObject()
  clientExtensionResults: any;

  @IsIn(['public-key'])
  type: 'public-key';
}
