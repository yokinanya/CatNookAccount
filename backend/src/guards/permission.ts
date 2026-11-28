import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { db } from '../services/postgres';

const ADMIN_ROLE = 'admin';
const BANNED_STATUS = -1;

function getSession(context: ExecutionContext) {
  return context.switchToHttp().getRequest<Request>().session;
}

@Injectable()
export class CheckAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const session = getSession(context);
    if (session?.login === true && typeof session.uid === 'number') {
      return true;
    }

    throw new UnauthorizedException('请先登录');
  }
}

@Injectable()
export class isAdmin implements CanActivate {
  async canActivate(context: ExecutionContext) {
    const session = getSession(context);
    if (session?.login !== true || typeof session.uid !== 'number') {
      return false;
    }

    const { rows } = await db.query<{ role?: string; status?: number }>(
      'select role, status from "user" where id = $1',
      [session.uid],
    );
    const user = rows[0];
    if (!user || user.status === BANNED_STATUS) return false;

    return user.role === ADMIN_ROLE;
  }
}
