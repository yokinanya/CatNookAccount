import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Oauth2Controller } from './oauth2.controller';
import { Oauth2Service } from './oauth2.service';
import { Oauth2ClientService } from './oauth2.client.service';
import { OidcController } from './oidc.controller';
import { OidcService } from './oidc.service';
import { OauthClient } from '@/entities/OauthClient';
import { OauthAuthCode } from '@/entities/OauthAuthCode';
import { OauthAccessToken } from '@/entities/OauthAccessToken';
import { OauthRefreshToken } from '@/entities/OauthRefreshToken';
import { OauthAuthorization } from '@/entities/OauthAuthorization';
import { User } from '@/entities/User';

@Module({
  imports: [
    MikroOrmModule.forFeature([
      OauthClient,
      OauthAuthCode,
      OauthAccessToken,
      OauthRefreshToken,
      OauthAuthorization,
      User,
    ]),
  ],
  controllers: [Oauth2Controller, OidcController],
  providers: [Oauth2Service, Oauth2ClientService, OidcService],
})
export class Oauth2Module {}
