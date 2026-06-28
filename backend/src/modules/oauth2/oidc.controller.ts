import { Controller, Get, Header, HttpCode } from '@nestjs/common';
import { OidcService } from './oidc.service';

@Controller('.well-known')
export class OidcController {
  constructor(private readonly oidcService: OidcService) {}

  @Get('openid-configuration')
  @HttpCode(200)
  @Header('Content-Type', 'application/json; charset=utf-8')
  getOpenIdConfiguration() {
    return this.oidcService.getProviderMetadata();
  }

  @Get('jwks.json')
  @HttpCode(200)
  @Header('Content-Type', 'application/json; charset=utf-8')
  async getJwks() {
    return await this.oidcService.getJwks();
  }
}
