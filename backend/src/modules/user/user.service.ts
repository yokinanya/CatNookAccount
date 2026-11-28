import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager, EntityRepository, QueryOrder } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import bcrypt from 'bcryptjs';
import type { AppSession } from '@/types/session';
import { User } from '@/entities/User';
import { UserIp } from '@/entities/UserIp';
import { AuthMailService } from '@/modules/auth/auth.mail.service';
import { UNAME_REG } from '@/modules/auth/auth.dto';
import {
  escapeWildcards,
  isEmail,
  randomString,
} from '@/Utils';
import { toPublicUserPayload } from '@/Utils/user';
import {
  LoginLogDto,
  UpdateApikeyDto,
  UpdateEmailDto,
  UpdateNameDto,
  UpdatePasswordDto,
} from './user.dto';

const BCRYPT_ROUNDS = 10;
const API_KEY_LENGTH = 32;
const API_KEY_MAX_ATTEMPTS = 5;

@Injectable()
export class UserService {
  constructor(
    readonly authMailService: AuthMailService,
    @InjectRepository(User)
    readonly userRepository: EntityRepository<User>,
    @InjectRepository(UserIp)
    readonly userIpRepository: EntityRepository<UserIp>,
    protected readonly em: EntityManager,
  ) {}

  // 获取当前用户信息
  async info(session: AppSession) {
    const user = await this.getOwnUser(session.uid);

    const lastLogin = await this.userIpRepository.findOne(
      { uid: user.id },
      { orderBy: { time: QueryOrder.DESC } },
    );

    return {
      msg: '获取成功',
      data: {
        ...toPublicUserPayload(user),
        lastLoginIp: lastLogin?.ip,
        lastLoginTime: lastLogin?.time,
      },
    };
  }

  // 更新用户名
  async updateName(session: AppSession, body: UpdateNameDto) {
    const user = await this.getOwnUser(session.uid);

    if (user.username === body.username) {
      throw new BadRequestException('与原用户名相符，无需更改');
    }

    await this.validateUName(body.username);
    const existing = await this.userRepository.findOne({
      username: body.username,
    });
    if (existing) throw new BadRequestException('该用户名已被占用，请换一个新的');

    user.username = body.username;
    // 用户名变更后旧的 PassKey 绑定信息不再可信，需要重新注册
    user.authDevice = undefined;
    await this.em.flush();

    return { msg: '更新用户名成功' };
  }

  // 更新邮箱
  async updateEmail(session: AppSession, body: UpdateEmailDto) {
    isEmail(body.email);

    await this.authMailService.verifyCode(
      session,
      body.email,
      body.code,
      'changeEmail',
    );

    const existing = await this.userRepository.findOne({ email: body.email });
    if (existing) {
      throw new BadRequestException('该邮箱已被其他用户绑定，请换一个新的');
    }

    const user = await this.getOwnUser(session.uid);
    user.email = body.email;
    user.emailVerified = true;
    user.authDevice = undefined;
    await this.em.flush();

    session.email = body.email;
    return { msg: '更新邮箱成功' };
  }

  // 更新密码
  async updatePassword(session: AppSession, body: UpdatePasswordDto) {
    const user = await this.getOwnUser(session.uid);
    if (!user.password) throw new BadRequestException('未设置密码');

    const matched = await bcrypt.compare(body.password.old, user.password);
    if (!matched) throw new BadRequestException('原密码错误');

    user.password = await bcrypt.hash(body.password.new, BCRYPT_ROUNDS);
    await this.em.flush();

    return { msg: '更新密码成功' };
  }

  // 更新 Apikey
  async updateApikey(session: AppSession, body: UpdateApikeyDto) {
    const user = await this.getOwnUser(session.uid);

    user.apikey =
      body.apikey === 'true' ? await this.generateApiKey() : undefined;
    await this.em.flush();

    return { msg: '更新 Apikey 成功' };
  }

  // 登录日志
  async loginLog(session: AppSession, query: LoginLogDto) {
    return await this.paginateLoginLogs({ uid: session.uid }, query);
  }

  // （管理员接口）根据 UID 获取用户信息
  async info_(uid: number) {
    const user = await this.userRepository.findOne({ id: uid });
    return { msg: '获取成功', data: user };
  }

  // 用户名格式验证
  async validateUName(uname: string) {
    if (!UNAME_REG.test(uname)) {
      throw new HttpException(
        '用户名或密码不符合规范',
        HttpStatus.EXPECTATION_FAILED,
      );
    }
    return true;
  }

  protected async paginateLoginLogs(
    where: Record<string, any>,
    query: LoginLogDto,
  ) {
    const { page, pageSize, sortBy, sortDesc, search } = query;

    if (search) {
      const escapedSearch = escapeWildcards(search);
      where['$or'] = [
        { ip: { $like: `%${escapedSearch}%` } },
        { location: { $like: `%${escapedSearch}%` } },
        { device: { $like: `%${escapedSearch}%` } },
      ];
    }

    const orderBy = {
      [sortBy || 'id']: sortDesc ? QueryOrder.DESC : QueryOrder.ASC,
    };

    const [records, count] = await this.userIpRepository.findAndCount(where, {
      orderBy,
      limit: pageSize,
      offset: (page - 1) * pageSize,
    });

    return {
      msg: '获取成功',
      data: {
        totalCount: count,
        totalPages: Math.ceil(count / pageSize),
        records,
      },
    };
  }

  protected async getOwnUser(uid?: number) {
    if (typeof uid !== 'number') {
      throw new HttpException('请先登录', HttpStatus.UNAUTHORIZED);
    }

    const user = await this.userRepository.findOne({ id: uid });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  protected async generateApiKey() {    for (let attempt = 0; attempt < API_KEY_MAX_ATTEMPTS; attempt++) {
      const apikey = randomString(API_KEY_LENGTH);
      const existing = await this.userRepository.findOne({ apikey });
      if (!existing) return apikey;
    }

    throw new HttpException(
      '生成 APIKEY 失败，请重试',
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
  }
}
