import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import bcrypt from 'bcryptjs';
import type { AppSession } from '@/types/session';
import { User } from '@/entities/User';
import {
  emailTemplate,
  isEmail,
  randomNumericCode,
  timingSafeEqualString,
} from '@/Utils';
import { timeUuid } from '@/Utils/uuid';
import {
  MailCodeKey,
  MailPayload,
  isMailCodeKey,
  isMailLinkKey,
} from './auth.interface';

const CODE_LENGTH = 6;
const CODE_TTL_MS = 5 * 60 * 1000;
const CODE_RESEND_INTERVAL_MS = 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;
const LINK_TTL_MINUTES = 10;
const BCRYPT_ROUNDS = 10;
const TIMESTAMP_LENGTH = 13;
const MAIL_SUBJECT = 'CatNook | 邮箱验证';

@Injectable()
export class AuthMailService {
  constructor(private readonly em: EntityManager) {}

  // 创建验证码并返回待发送邮件
  async createCode(
    session: AppSession,
    receiver: string,
    type: string,
  ): Promise<MailPayload> {
    if (!isMailCodeKey(type)) throw new BadRequestException('未知的验证码类型');
    if (type !== 'reg' && !session.login) {
      throw new HttpException('你是不是没登录？', HttpStatus.UNAUTHORIZED);
    }

    isEmail(receiver);
    this.assertResendInterval(session, type);

    const now = Date.now();
    const code = randomNumericCode(CODE_LENGTH);
    session[type] = {
      email: receiver,
      code,
      expire: now + CODE_TTL_MS,
      attempts: 0,
      sentAt: now,
    };

    return {
      to: receiver,
      subject: MAIL_SUBJECT,
      html: await emailTemplate(type, code),
    };
  }

  // 校验邮箱验证码
  verifyCode(
    session: AppSession,
    email: string,
    code: string,
    type: string,
  ): { msg: string } {
    if (!isMailCodeKey(type)) throw new BadRequestException('未知的验证码类型');

    const state = session[type];
    if (!state) throw new BadRequestException('验证码不正确');
    if (email !== state.email) throw new BadRequestException('邮箱不对应！');

    if (Date.now() > state.expire) {
      session[type] = null;
      throw new BadRequestException('该验证码已过期，请重新获取');
    }

    if (!timingSafeEqualString(code, state.code)) {
      state.attempts += 1;
      if (state.attempts >= MAX_CODE_ATTEMPTS) {
        session[type] = null;
        throw new HttpException(
          '验证码尝试次数过多，请重新获取',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw new BadRequestException('验证码不正确');
    }

    session[type] = null;
    return { msg: '验证码验证成功！' };
  }

  // 创建验证链接。邮箱未注册时返回 null，调用方统一返回成功提示以避免用户枚举。
  async createLink(
    receiver: string,
    type: string,
  ): Promise<MailPayload | null> {
    if (!isMailLinkKey(type)) throw new BadRequestException('未知的验证码类型');
    isEmail(receiver);

    const user = await this.em.findOne(User, { email: receiver });
    if (!user) {
      Logger.warn(`密码重置请求命中未注册邮箱：${receiver}`);
      return null;
    }

    const token = timeUuid();
    user.verifyToken = token;
    await this.em.flush();

    return {
      to: receiver,
      subject: MAIL_SUBJECT,
      html: await emailTemplate(type, token),
    };
  }

  async verifyLink(code: string) {
    const user = await this.em.findOne(User, { verifyToken: code });
    if (!user) throw new BadRequestException('验证链接已过期或不存在！');

    const issuedAt = Number(code.slice(code.length - TIMESTAMP_LENGTH));
    if (
      !Number.isFinite(issuedAt) ||
      Date.now() - issuedAt > LINK_TTL_MINUTES * 60 * 1000
    ) {
      user.verifyToken = null;
      await this.em.flush();
      throw new BadRequestException('验证链接已过期！');
    }

    user.verifyToken = null;
    await this.em.flush();
    return user;
  }

  async resetPassword(code: string, password: string) {
    const user = await this.verifyLink(code);
    user.password = await bcrypt.hash(password, BCRYPT_ROUNDS);
    await this.em.flush();
    return { msg: '密码重置成功' };
  }

  private assertResendInterval(session: AppSession, type: MailCodeKey) {
    const previous = session[type];
    if (previous && Date.now() - previous.sentAt < CODE_RESEND_INTERVAL_MS) {
      throw new HttpException(
        '验证码发送过于频繁，请稍后再试',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
