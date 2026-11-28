import { HttpException, HttpStatus, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { PostgreSqlDriver } from '@mikro-orm/postgresql';

import { RateLimiterModule, RateLimiterGuard } from 'nestjs-rate-limiter';

import AppConfig from './services/config';

import { MainModule } from './modules/main/main.module';
import { AuthModule } from './modules/auth/auth.module';
import { UserModule } from './modules/user/user.module';
import { Oauth2Module } from './modules/oauth2/oauth2.module';
import { SiteModule } from './modules/site/site.module';

// 单个 IP 在 60 秒内最多 300 次请求，超出后封禁 30 秒。
const RATE_LIMIT_POINTS = 300;
const RATE_LIMIT_DURATION_SECONDS = 60;
const RATE_LIMIT_BLOCK_SECONDS = 30;
const MILLISECONDS_PER_SECOND = 1000;

@Module({
  imports: [
    MikroOrmModule.forRoot({
      entities: ['../dist/entities/*.js'],
      entitiesTs: ['./entities/*.ts'],
      autoLoadEntities: true,
      dbName: AppConfig.database.database,
      host: AppConfig.database.host,
      user: AppConfig.database.user,
      password: AppConfig.database.password,
      port: AppConfig.database.port,
      driver: PostgreSqlDriver,
      pool: { min: 2, max: AppConfig.database.maxConnections },
    }),
    RateLimiterModule.register({
      for: 'Express',
      type: 'Memory',
      keyPrefix: 'global',
      points: RATE_LIMIT_POINTS,
      pointsConsumed: 1,
      duration: RATE_LIMIT_DURATION_SECONDS,
      blockDuration: RATE_LIMIT_BLOCK_SECONDS,
      queueEnabled: false,
      // 均匀排队会给每个请求人为加延迟，这里必须关闭。
      execEvenly: false,
      clearExpiredByTimeout: true,
      omitResponseHeaders: false,
      logger: false,
      customResponseSchema: (req) => {
        throw new HttpException(
          `你的操作太快了，请等待${Math.round(
            req.msBeforeNext / MILLISECONDS_PER_SECOND,
          )}秒后重试`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      },
    }),
    MainModule,
    AuthModule,
    UserModule,
    Oauth2Module,
    SiteModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: RateLimiterGuard,
    },
  ],
})
export class AppModule {}
