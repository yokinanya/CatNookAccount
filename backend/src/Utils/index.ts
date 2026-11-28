import { HttpException, HttpStatus } from '@nestjs/common';
import { randomBytes, randomInt, timingSafeEqual } from 'crypto';
import fs from 'fs-extra';
import Handlebars, { TemplateDelegate } from 'handlebars';
import mjml2html from 'mjml';
import { EMAIL_REG, PWD_REG } from 'src/modules/auth/auth.dto';

const LOWER_CASE_CHARS = 'abcdefghijklmnopqrstuvwxyz';
const UPPER_CASE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const NUMERIC_CHARS = '0123456789';
const ALL_CHARS = LOWER_CASE_CHARS + UPPER_CASE_CHARS + NUMERIC_CHARS;
const MIN_RANDOM_STRING_LENGTH = 3;
const DEFAULT_TOKEN_BYTES = 32;
const NUMERIC_CODE_BOUND = 10;

const templateCache = new Map<string, TemplateDelegate>();

const pickChar = (chars: string) => chars[randomInt(chars.length)];

/**
 * 生成包含小写、大写、数字的随机字符串。
 * 使用 CSPRNG，可用于 client secret、授权码、refresh token 等安全敏感场景。
 */
export const randomString = (length: number) => {
  if (!Number.isInteger(length) || length < MIN_RANDOM_STRING_LENGTH) {
    throw new Error(`randomString 长度必须是不小于 ${MIN_RANDOM_STRING_LENGTH} 的整数`);
  }

  const chars = [pickChar(LOWER_CASE_CHARS), pickChar(UPPER_CASE_CHARS), pickChar(NUMERIC_CHARS)];
  while (chars.length < length) {
    chars.push(pickChar(ALL_CHARS));
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join('');
};

export const randomToken = (bytes = DEFAULT_TOKEN_BYTES) =>
  randomBytes(bytes).toString('base64url');

export const randomNumericCode = (length: number) => {
  if (!Number.isInteger(length) || length <= 0) {
    throw new Error('验证码长度必须是正整数');
  }

  let code = '';
  for (let i = 0; i < length; i++) {
    code += String(randomInt(NUMERIC_CODE_BOUND));
  }
  return code;
};

// 定长字符串比较，避免通过响应时间推断内容
export const timingSafeEqualString = (a: string, b: string) => {
  const left = Buffer.from(a ?? '', 'utf8');
  const right = Buffer.from(b ?? '', 'utf8');

  if (left.length !== right.length) {
    timingSafeEqual(left, left);
    return false;
  }

  return timingSafeEqual(left, right);
};

// 校验邮箱格式
export const isEmail = (email: string) => {
  if (!EMAIL_REG.test(email))
    throw new HttpException(
      '请输入正确的邮箱地址！',
      HttpStatus.EXPECTATION_FAILED,
    );
  return true;
};

export const validatePassword = (passwd: string) => {
  if (!PWD_REG.test(passwd))
    throw new HttpException('密码格式不正确', HttpStatus.EXPECTATION_FAILED);
  return true;
};

export async function emailTemplate(type: string, v: string) {
  if (!templateCache.has(type)) {
    const file = `template/email/${type}.mjml`;
    templateCache.set(
      type,
      Handlebars.compile(await fs.readFile(file, 'utf8')),
    );
  }

  const template = templateCache.get(type);
  const output = await mjml2html(template({ v, year: new Date().getFullYear() }));
  return output.html;
}

// base64 转 Uint8Array
export const base64ToUint8Array = (base64: string) => {
  const binary_string = atob(base64);
  const len = binary_string.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary_string.charCodeAt(i);
  }
  return bytes;
};

// Uint8Array 转 base64
export const uint8ArrayToBase64 = (u8: Uint8Array) => {
  let binary = '';
  const bytes = [].slice.call(new Uint8Array(u8));
  bytes.forEach((b: any) => (binary += String.fromCharCode(b)));
  return btoa(binary);
};

// 转义 SQL 的通配符以防止 SQL 注入
export const escapeWildcards = (searchTerm: string): string => {
  if (!searchTerm) return searchTerm;
  // 转义 % 和 _ 字符
  return searchTerm.replace(/[%_]/g, '\\$&');
};
