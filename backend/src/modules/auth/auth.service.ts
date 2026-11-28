import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import bcrypt from 'bcryptjs';
import type { Request } from 'express';
import type { AppSession } from '@/types/session';
import useragent from 'express-useragent';
import { User } from '@/entities/User';
import { UserIp } from '@/entities/UserIp';
import { Site } from '@/entities/Site';
import { randomToken } from '@/Utils';
import { toPublicUserPayload } from '@/Utils/user';
import { Ip2RegionService } from '@/services/ip2region';
import { EMAIL_REG, LoginDto, RegisterDto, UNAME_REG } from './auth.dto';
import { AuthMailService } from './auth.mail.service';
import { LoginThrottle } from './auth.throttle';

const BCRYPT_ROUNDS = 10;
const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'root',
  'system',
  'support',
]);
const UNIQUE_VIOLATION_CODE = '23505';
const UNIQUE_VIOLATION_NAME = 'UniqueConstraintViolationException';
const DAILY_STATISTIC_UPSERT = `insert into "daily_statistics" ("date", "count") values (current_date, 1)
  on conflict ("date") do update set "count" = "daily_statistics"."count" + 1`;

const isUniqueViolation = (error: unknown) => {
  const candidate = error as { code?: string; name?: string };
  return (
    candidate?.code === UNIQUE_VIOLATION_CODE ||
    candidate?.name === UNIQUE_VIOLATION_NAME
  );
};

@Injectable()
export class AuthService {
  private readonly loginThrottle = new LoginThrottle();
  private dummyHashPromise?: Promise<string>;

  constructor(
    private readonly em: EntityManager,
    private readonly mailService: AuthMailService,
  ) {}

  // 登录
  async login(req: Request, body: LoginDto) {
    const throttleKey = `login:${body.username.toLowerCase()}`;
    this.loginThrottle.assertAllowed(throttleKey);

    const isEmailLogin = EMAIL_REG.test(body.username);
    const user = isEmailLogin
      ? await this.em.findOne(User, { email: body.username })
      : await this.em.findOne(User, { username: body.username });

    const passwordMatches = await this.comparePassword(
      body.password,
      user?.password,
    );

    if (!user || !passwordMatches) {
      this.loginThrottle.recordFailure(throttleKey);
      throw new HttpException('用户名或密码错误', HttpStatus.UNAUTHORIZED);
    }

    this.loginThrottle.reset(throttleKey);
    return await this.loginInfo(req, user);
  }

  // 注册
  async register(session: AppSession, body: RegisterDto) {
    await this.assertRegistrationAllowed();
    this.assertUsernameAllowed(body.username);
    await this.assertEmailAvailable(body.email);
    await this.assertUsernameAvailable(body.username);
    await this.mailService.verifyCode(session, body.email, body.code, 'reg');

    try {
      await this.em.transactional(async (em) => {
        const newUser = em.create(User, {
          username: body.username,
          password: await bcrypt.hash(body.password, BCRYPT_ROUNDS),
          email: body.email,
          emailVerified: true,
          status: 0,
          role: 'default',
          regTime: Date.now().toString(),
        });
        await em.persist(newUser).flush();
        await em.getConnection().execute(DAILY_STATISTIC_UPSERT);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new HttpException(
          '该邮箱或用户名已被注册',
          HttpStatus.CONFLICT,
        );
      }
      Logger.error(
        `注册失败：${error instanceof Error ? error.stack : String(error)}`,
      );
      throw new HttpException(
        '注册失败，请联系网站管理员',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }

    return { msg: '好耶，你注册成功了~' };
  }

  // 登出
  async logout(session: AppSession) {
    if (!session.login) {
      throw new HttpException(
        '登出失败，你是不是没登录？',
        HttpStatus.UNAUTHORIZED,
      );
    }
    await this.destroySession(session);
    return { msg: '登出成功' };
  }

  // 登录成功后的会话处理与响应体
  async loginInfo(req: Request, user: User) {
    if (user.status === -1) {
      throw new HttpException(
        '你已被封禁，禁止登录。详情请联系管理员',
        HttpStatus.FORBIDDEN,
      );
    }

    const { ip, loginTime } = await this.recordLoginIP(req, user);
    const payload = toPublicUserPayload(user);

    // 重新生成会话 ID，防御会话固定攻击。
    // regenerate 会把 req.session 换成新的对象，因此之后必须通过 req.session 写入。
    await this.regenerateSession(req.session);
    const session = req.session;
    session.login = true;
    session.uid = user.id;
    session.email = user.email;

    return {
      msg: '登录成功',
      data: { ...payload, lastLoginIp: ip, lastLoginTime: loginTime },
    };
  }

  // 检查邮箱可用性
  async checkEmail(body: { email: string }) {
    await this.assertEmailAvailable(body.email);
    return { msg: '恭喜，该邮箱可用~' };
  }

  // 检查用户名可用性
  async checkUserName(body: { username: string }) {
    await this.assertUsernameAvailable(body.username);
    return { msg: '恭喜，该用户名可用~' };
  }

  // 按用户名或邮箱查找用户（WebAuthn 登录使用）
  async findUserByUsernameOrEmail(usernameOrEmail: string) {
    const user = EMAIL_REG.test(usernameOrEmail)
      ? await this.em.findOne(User, { email: usernameOrEmail })
      : await this.em.findOne(User, { username: usernameOrEmail });

    if (!user) throw new NotFoundException('用户不存在');
    return user;
  }

  // 是否允许注册
  async assertRegistrationAllowed() {
    const option = await this.em.findOne(Site, { optionName: 'allowReg' });
    if (option && option.value === 'false') {
      throw new HttpException(
        '本站已关闭用户注册功能！',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }

  private assertUsernameAllowed(username: string) {
    if (!UNAME_REG.test(username)) {
      throw new HttpException(
        '用户名或密码不符合规范',
        HttpStatus.EXPECTATION_FAILED,
      );
    }
    if (RESERVED_USERNAMES.has(username.toLowerCase())) {
      throw new HttpException('禁止该用户名', HttpStatus.EXPECTATION_FAILED);
    }
  }

  private async assertEmailAvailable(email: string) {
    const existing = await this.em.findOne(User, { email });
    if (existing) throw new BadRequestException('该邮箱已被注册！');
  }

  private async assertUsernameAvailable(username: string) {
    const existing = await this.em.findOne(User, { username });
    if (existing) throw new BadRequestException('该用户名已被占用！');
  }

  private async comparePassword(password: string, hash?: string) {
    if (hash) return await bcrypt.compare(password, hash);

    // 用户不存在时同样执行一次 bcrypt，避免通过响应时间判断账号是否存在
    this.dummyHashPromise ??= bcrypt.hash(randomToken(16), BCRYPT_ROUNDS);
    await bcrypt.compare(password, await this.dummyHashPromise);
    return false;
  }

  private regenerateSession(session: AppSession) {    return new Promise<void>((resolve, reject) => {
      session.regenerate((error) => (error ? reject(error) : resolve()));
    });
  }

  private destroySession(session: AppSession) {
    return new Promise<void>((resolve, reject) => {
      session.destroy((error) => (error ? reject(error) : resolve()));
    });
  }

  // 记录登录 IP
  async recordLoginIP(req: Request, user: User) {
    const ip = req.ip ?? 'unknown';
    const loginTime = new Date();
    const region = await Ip2RegionService.search(
      ip,
      req.headers['cf-ipcountry'],
    );
    const ua = useragent.parse(req.headers['user-agent'] ?? '');
    const device = `${ua.os} / ${ua.browser} ${ua.version}`;

    const userIp = this.em.create(UserIp, {
      uid: user.id,
      ip,
      location: region,
      device,
      time: loginTime,
    });
    await this.em.persist(userIp).flush();

    return { ip, loginTime };
  }
}
