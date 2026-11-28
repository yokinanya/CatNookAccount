import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { map } from 'rxjs/operators';
import { NyaResponse } from 'src/types';
import { GLOBAL_PREFIX } from 'src/types/const';

@Injectable()
export class GlobalResponseInterceptor implements NestInterceptor {
  // 这些端点遵循 OAuth2 / OIDC 标准响应格式，不做统一包装
  private readonly ignoredPaths = new Set([
    `/${GLOBAL_PREFIX}/oauth2/token`,
    `/${GLOBAL_PREFIX}/oauth2/revoke`,
    `/${GLOBAL_PREFIX}/oauth2/userinfo`,
    '/.well-known/openid-configuration',
    '/.well-known/jwks.json',
  ]);

  intercept(context: ExecutionContext, next: CallHandler) {
    const ctx = context.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();
    const statusCode = res.statusCode;

    if (this.ignoredPaths.has(req.path)) {
      return next.handle();
    }

    return next.handle().pipe(
      map(({ msg: m, data }: { msg?: string; data?: unknown } = {}) => {
        const body: NyaResponse<unknown> = {
          code: statusCode,
          msg: m ?? 'success',
          data,
          time: Date.now(),
        };
        return body;
      }),
    );
  }
}
