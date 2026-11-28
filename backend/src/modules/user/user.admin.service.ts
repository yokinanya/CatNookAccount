import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { QueryOrder } from '@mikro-orm/core';
import bcrypt from 'bcryptjs';
import { UserService } from './user.service';
import { User } from '@/entities/User';
import { db } from '@/services/postgres';
import { escapeWildcards } from '@/Utils';
import { toAdminUserPayload } from '@/Utils/user';
import {
  DeleteUserAdminDto,
  LoginLogDto,
  UpdateUserAdminDto,
} from './user.dto';

const BCRYPT_ROUNDS = 10;
const BANNED_STATUS = -1;

const REVOKE_SESSIONS_SQL = `delete from "user_session" where "sess"->>'uid' = $1`;
const REVOKE_ACCESS_TOKENS_SQL = `update "oauth_access_tokens"
  set "revokedAt" = now(), "updatedAt" = now()
  where "userId" = $1 and "revokedAt" is null`;
const REVOKE_REFRESH_TOKENS_SQL = `update "oauth_refresh_tokens"
  set "revokedAt" = now()
  where "userId" = $1 and "revokedAt" is null`;
const REVOKE_AUTH_CODES_SQL = `delete from "oauth_auth_codes" where "userId" = $1`;

@Injectable()
export class UserAdminService extends UserService {
  // 用户列表
  async list(
    page: number,
    pageSize: number,
    sortBy: string,
    sortDesc: boolean,
    search: string,
  ) {
    const where: Record<string, any> = {};
    if (search) {
      const escapedSearch = escapeWildcards(search);
      where['$or'] = [
        { username: { $like: `%${escapedSearch}%` } },
        { role: { $like: `%${escapedSearch}%` } },
        { email: { $like: `%${escapedSearch}%` } },
        { apikey: { $like: `%${escapedSearch}%` } },
      ];
      if (!isNaN(Number(search))) {
        where['$or'].push({ id: Number(search) });
        where['$or'].push({ status: Number(search) });
      }
    }

    const orderBy = {
      [sortBy || 'id']: sortDesc ? QueryOrder.DESC : QueryOrder.ASC,
    };

    const [users, count] = await this.userRepository.findAndCount(where, {
      orderBy,
      limit: pageSize,
      offset: (page - 1) * pageSize,
    });

    return {
      msg: '获取成功',
      data: {
        totalCount: count,
        totalPages: Math.ceil(count / pageSize),
        users: users.map((user) => toAdminUserPayload(user)),
      },
    };
  }

  // 更新指定用户信息
  async update_(body: UpdateUserAdminDto) {
    const user = await this.userRepository.findOne({ id: body.id });
    if (!user) throw new NotFoundException('User not found');

    if (user.username !== body.username) {
      await this.validateUName(body.username);
      const existing = await this.userRepository.findOne({
        username: body.username,
      });
      if (existing) throw new BadRequestException('该用户名已被占用，请换一个新的');
    }

    if (body.password && body.password !== user.password) {
      user.password = await bcrypt.hash(body.password, BCRYPT_ROUNDS);
    }

    await this.applyApikey(user, body.apikey);
    user.username = body.username;
    user.email = body.email;
    user.status = Number(body.status);
    user.role = body.role;
    await this.em.flush();

    if (user.status === BANNED_STATUS) {
      await this.revokeAccess(user.id);
    }

    return { msg: '更新成功' };
  }

  // 删除用户
  async delete(body: DeleteUserAdminDto) {
    const user = await this.userRepository.findOne({ id: body.id });
    if (user) {
      await this.revokeAccess(user.id);
      await this.em.removeAndFlush(user);
    }

    return { msg: '删除成功' };
  }

  // 登录日志
  async adminLoginLog(query: LoginLogDto) {
    return await this.paginateLoginLogs({}, query);
  }

  private async applyApikey(user: User, apikey?: string) {
    if (apikey === 'true') {
      user.apikey = await this.generateApiKey();
      return;
    }

    if (apikey === 'false' || apikey === '') {
      user.apikey = undefined;
    }
  }

  // 封禁或删除用户时立即失效其会话与已签发的 OAuth2 凭据
  private async revokeAccess(uid: number) {
    await db.query(REVOKE_SESSIONS_SQL, [String(uid)]);
    await db.query(REVOKE_ACCESS_TOKENS_SQL, [uid]);
    await db.query(REVOKE_REFRESH_TOKENS_SQL, [uid]);
    await db.query(REVOKE_AUTH_CODES_SQL, [uid]);
  }
}
