import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { NyaResponse } from 'src/types';

const CLIENT_ERROR_FALLBACK = '请求失败';
const SERVER_ERROR_MESSAGE = '服务器内部错误';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  catch(exception: any, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const isServerError = status >= HttpStatus.INTERNAL_SERVER_ERROR;

    Logger.error(
      `[${status}] ${request.ip} [${request.method}] ${request.originalUrl} ${
        isServerError
          ? '🤣👉 ' +
            (exception instanceof Error ? exception.stack : String(exception))
          : ''
      }`,
    );

    // 5xx 只返回通用文案，避免把数据库/内部实现细节暴露给客户端
    const sendBody: NyaResponse<null> = {
      code: status,
      msg: isServerError
        ? SERVER_ERROR_MESSAGE
        : (exception?.message ?? CLIENT_ERROR_FALLBACK),
      data: null,
      time: Date.now(),
      path: request.originalUrl,
    };

    response.status(status).json(sendBody);
  }
}
