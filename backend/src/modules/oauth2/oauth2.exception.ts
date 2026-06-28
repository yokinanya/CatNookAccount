import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';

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
        `Bearer error="${normalized.error}", error_description="${normalized.error_description}"`,
      );
    }

    response.status(status).json(normalized);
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