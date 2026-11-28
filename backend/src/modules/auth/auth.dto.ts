import {
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  IsIn,
  IsObject,
  IsOptional,
} from 'class-validator';
import { Transform } from 'class-transformer';
import type { AuthenticationResponseJSON } from '@simplewebauthn/types';
import { MailCodeType, MailLinkType } from './auth.interface';

export const EMAIL_REG =
  /^([a-zA-Z0-9_.+-])+@(([a-zA-Z0-9-])+\.)+([a-zA-Z]{2,6})$/;
export const UNAME_REG = /^[a-zA-Z0-9_-]{4,16}$/;

// 6-20位字符,允许英文字母、数字和特殊字符
export const PWD_REG = /^[a-zA-Z0-9!@#$%^&*()_+\-=[\]{}|\\:;"'<>,.?/~`]{6,20}$/;

const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 20;
const MIN_USERNAME_LENGTH = 4;
const MAX_USERNAME_LENGTH = 16;
const MAX_LOGIN_ACCOUNT_LENGTH = 128;
const MAX_MAIL_CODE_LENGTH = 128;

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

class PasswordDto {
  @Transform(trimString)
  @IsNotEmpty({ message: '密码不能为空' })
  @IsString({ message: '密码不符合规范' })
  @MinLength(MIN_PASSWORD_LENGTH, {
    message: `密码长度不能小于 ${MIN_PASSWORD_LENGTH} 个字符`,
  })
  @MaxLength(MAX_PASSWORD_LENGTH, {
    message: `密码长度不能超过 ${MAX_PASSWORD_LENGTH} 个字符`,
  })
  @Matches(PWD_REG, {
    message: '密码不符合规范',
  })
  password: string;
}

export class LoginDto extends PasswordDto {
  // 登录允许用户名或邮箱，因此上限放宽到 128
  @Transform(trimString)
  @IsNotEmpty({ message: '用户名不能为空' })
  @IsString({ message: '用户名不符合规范' })
  @MinLength(MIN_USERNAME_LENGTH, {
    message: `用户名长度不能小于 ${MIN_USERNAME_LENGTH} 个字符`,
  })
  @MaxLength(MAX_LOGIN_ACCOUNT_LENGTH, {
    message: `用户名长度不能超过 ${MAX_LOGIN_ACCOUNT_LENGTH} 个字符`,
  })
  username: string;
}

export class UsernameDto {
  @Transform(trimString)
  @IsNotEmpty({ message: '用户名不能为空' })
  @IsString({ message: '用户名不符合规范' })
  @MinLength(MIN_USERNAME_LENGTH, {
    message: `用户名长度不能小于 ${MIN_USERNAME_LENGTH} 个字符`,
  })
  @MaxLength(MAX_LOGIN_ACCOUNT_LENGTH, {
    message: `用户名长度不能超过 ${MAX_LOGIN_ACCOUNT_LENGTH} 个字符`,
  })
  username: string;
}

export class CheckUsernameDto {
  @Transform(trimString)
  @IsNotEmpty({ message: '用户名不能为空' })
  @IsString({ message: '用户名不符合规范' })
  @Matches(UNAME_REG, { message: '用户名不符合规范' })
  username: string;
}

export class RegisterDto extends PasswordDto {
  @Transform(trimString)
  @IsNotEmpty({ message: '用户名不能为空' })
  @IsString({ message: '用户名不符合规范' })
  @MinLength(MIN_USERNAME_LENGTH, {
    message: `用户名长度不能小于 ${MIN_USERNAME_LENGTH} 个字符`,
  })
  @MaxLength(MAX_USERNAME_LENGTH, {
    message: `用户名长度不能超过 ${MAX_USERNAME_LENGTH} 个字符`,
  })
  @Matches(UNAME_REG, {
    message: '用户名不符合规范',
  })
  username: string;

  @Transform(trimString)
  @IsNotEmpty({ message: '验证码不能为空' })
  @IsString({ message: '验证码不符合规范' })
  @MaxLength(MAX_MAIL_CODE_LENGTH, { message: '验证码不符合规范' })
  code: string;

  @Transform(trimString)
  @IsNotEmpty({ message: '邮箱不能为空' })
  @IsString({ message: '邮箱不符合规范' })
  @Matches(EMAIL_REG, {
    message: '邮箱不符合规范',
  })
  email: string;
}

export class EmailDto {
  @Transform(trimString)
  @IsNotEmpty({ message: '邮箱不能为空' })
  @IsString({ message: '邮箱不符合规范' })
  @Matches(EMAIL_REG, {
    message: '邮箱不符合规范',
  })
  email: string;
}

export class SendEmailCodeDto extends EmailDto {
  @IsIn(MailCodeType, { message: '未知的验证码类型' })
  type: string;
}

export class SendEmailLinkDto extends EmailDto {
  @IsIn(MailLinkType, { message: '未知的验证码类型' })
  type: string;
}

export class ResetPasswordDto extends PasswordDto {
  @Transform(trimString)
  @IsNotEmpty({ message: '验证码不能为空' })
  @IsString({ message: '验证码不符合规范' })
  @MaxLength(MAX_MAIL_CODE_LENGTH, { message: '验证码不符合规范' })
  code: string;
}

export class VerifyAuthenticationDto implements AuthenticationResponseJSON {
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
