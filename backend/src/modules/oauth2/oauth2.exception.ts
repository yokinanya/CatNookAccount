import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';

const ASCII_ONLY = /^[\x20-\x7E]*$/;

export class Oauth2HttpException extends HttpException {
  constructor(
    public readonly error: string,
    public readonly errorDescription: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
  ) {
    super(errorDescription, status);
  }
}

@Catch()
export class Oauth2ExceptionFilter implements ExceptionFilter {
  catch(exception: any, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const normalized = this.normalizeError(exception, status, request.path);

    if (request.path.includes('/userinfo') || request.path.endsWith('/user')) {
      response.setHeader(
        'WWW-Authenticate',
        this.buildAuthenticateHeader(normalized),
      );
    }

    response.status(status).json(normalized);
  }

  /**
   * HTTP 头只允许可见 ASCII。错误描述默认是中文，直接写入会触发
   * ERR_INVALID_CHAR 并让进程崩溃，因此头部只保留 ASCII 内容。
   */
  private buildAuthenticateHeader(normalized: {
    error: string;
    error_description: string;
  }) {
    const error = normalized.error.replace(/[^\x20-\x7E]/g, '');
    if (!ASCII_ONLY.test(normalized.error_description)) {
      return `Bearer error="${error}"`;
    }

    const description = normalized.error_description.replace(/"/g, "'");
    return `Bearer error="${error}", error_description="${description}"`;
  }

  private normalizeError(exception: any, status: number, path: string) {
    if (exception instanceof Oauth2HttpException) {
      return {
        error: exception.error,
        error_description: exception.errorDescription,
      };
    }

    if (path.includes('/userinfo') || path.endsWith('/user')) {
      return {
        error: 'invalid_token',
        error_description: exception.message || 'access_token 无效',
      };
    }

    if (status === HttpStatus.UNAUTHORIZED) {
      return {
        error: 'invalid_client',
        error_description: exception.message || '客户端认证失败',
      };
    }

    return {
      error: status >= 500 ? 'server_error' : 'invalid_request',
      error_description: exception.message || '请求无效',
    };
  }
}
