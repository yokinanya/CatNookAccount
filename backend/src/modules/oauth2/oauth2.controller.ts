import {
  Controller,
  HttpCode,
  UseFilters,
  UseGuards,
  Headers,
  Session,
  Query,
  Param,
  Put,
  Post,
  Body,
  Get,
  Delete,
  ParseIntPipe,
} from '@nestjs/common';
import { Oauth2Service as Oauth2Services } from './oauth2.service';
import { Oauth2ClientService as Oauth2ClientServices } from './oauth2.client.service';
import { CheckAuthGuard, isAdmin } from 'src/guards/permission';
import {
  OauthBodyDto,
  NewOauthClientDto,
  OauthClientIdDto,
  OauthAuthorizationIdDto,
  AdminEditOauthClientDto,
  AuthorizeDto,
  GetClientsDto,
  EditOauthClientDto,
  RevokeTokenDto,
} from './oauth2.dto';
import { Oauth2ExceptionFilter } from './oauth2.exception';

const OK_STATUS = 200;

@Controller('oauth2')
export class Oauth2Controller {
  constructor(
    private readonly Oauth2Service: Oauth2Services,
    private readonly Oauth2ClientService: Oauth2ClientServices,
  ) {}

  // 获取应用信息（用于前端信息展示）
  @Get('client/:client_id')
  @UseGuards(CheckAuthGuard)
  @HttpCode(OK_STATUS)
  async clientInfo(@Param('client_id') clientId: string) {
    return await this.Oauth2ClientService.clientInfo(clientId);
  }

  // 生成授权 Code
  @Post('authorize')
  @UseGuards(CheckAuthGuard)
  @HttpCode(OK_STATUS)
  async authorize(
    @Session() session: Record<string, any>,
    @Query() query: AuthorizeDto,
  ) {
    return await this.Oauth2Service.authorize(session, query);
  }

  // 验证 Code，返回授权 Token
  @Post('token')
  @UseFilters(Oauth2ExceptionFilter)
  @HttpCode(OK_STATUS)
  async getToken(
    @Headers('authorization') authorization: string,
    @Body() body: OauthBodyDto,
  ) {
    return await this.Oauth2Service.getToken(authorization, body);
  }

  @Get('user')
  @UseFilters(Oauth2ExceptionFilter)
  @HttpCode(OK_STATUS)
  async getUserInfo(@Headers('authorization') authorization: string) {
    return await this.Oauth2Service.userInfo(authorization);
  }

  @Get('userinfo')
  @UseFilters(Oauth2ExceptionFilter)
  @HttpCode(OK_STATUS)
  async getOidcUserInfo(@Headers('authorization') authorization: string) {
    return await this.Oauth2Service.userInfo(authorization, true);
  }

  @Post('revoke')
  @UseFilters(Oauth2ExceptionFilter)
  @HttpCode(OK_STATUS)
  async revokeToken(
    @Headers('authorization') authorization: string,
    @Body() body: RevokeTokenDto,
  ) {
    return await this.Oauth2Service.revokeToken(authorization, body);
  }

  /**
   * 个人用户
   */
  // 获取自己创建的 oauth2 应用
  @Get('user/clients')
  @UseGuards(CheckAuthGuard)
  @HttpCode(OK_STATUS)
  async userClients(@Session() session: Record<string, any>) {
    return await this.Oauth2ClientService.myClients(session);
  }

  @Get('user/authorizations')
  @UseGuards(CheckAuthGuard)
  @HttpCode(OK_STATUS)
  async userAuthorizations(@Session() session: Record<string, any>) {
    return await this.Oauth2ClientService.myAuthorizations(session);
  }

  // 新建一个 oauth2 应用
  @Post('user/client')
  @UseGuards(CheckAuthGuard)
  @HttpCode(OK_STATUS)
  async createClient(
    @Session() session: Record<string, any>,
    @Body() body: NewOauthClientDto,
  ) {
    return await this.Oauth2ClientService.createClient(session, body);
  }

  // 编辑 oauth2 应用
  @Put('user/client')
  @UseGuards(CheckAuthGuard)
  @HttpCode(OK_STATUS)
  async editClient(
    @Session() session: Record<string, any>,
    @Body() body: EditOauthClientDto,
  ) {
    return await this.Oauth2ClientService.editMyClient(session, body);
  }

  // 删除 oauth2 应用
  @Delete('user/client')
  @UseGuards(CheckAuthGuard)
  @HttpCode(OK_STATUS)
  async delClient(
    @Session() session: Record<string, any>,
    @Body() body: OauthClientIdDto,
  ) {
    return await this.Oauth2ClientService.delMyClient(session, body);
  }

  @Delete('user/authorization')
  @UseGuards(CheckAuthGuard)
  @HttpCode(OK_STATUS)
  async revokeAuthorization(
    @Session() session: Record<string, any>,
    @Body() body: OauthAuthorizationIdDto,
  ) {
    return await this.Oauth2ClientService.revokeMyAuthorization(session, body);
  }

  // 重置 oauth2 应用密钥
  @Put('user/client/reset/:id')
  @UseGuards(CheckAuthGuard)
  @HttpCode(OK_STATUS)
  async resetKey(
    @Session() session: Record<string, any>,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return await this.Oauth2ClientService.resetSecret(session, id);
  }

  /**
   * 管理员接口
   */
  // 查看所有 oauth2 应用
  @Get('admin/clients')
  @UseGuards(CheckAuthGuard)
  @UseGuards(isAdmin)
  @HttpCode(OK_STATUS)
  async clients(@Query() query: GetClientsDto) {
    return await this.Oauth2ClientService.allClients(
      query.page,
      query.pageSize,
      query.sortBy,
      query.sortDesc,
      query.search,
    );
  }

  // 编辑指定 oauth2 应用
  @Put('admin/client')
  @UseGuards(CheckAuthGuard)
  @UseGuards(isAdmin)
  @HttpCode(OK_STATUS)
  async editAdminClient(@Body() body: AdminEditOauthClientDto) {
    return await this.Oauth2ClientService.editClient(body);
  }

  // 删除指定 oauth2 应用
  @Delete('admin/client')
  @UseGuards(CheckAuthGuard)
  @UseGuards(isAdmin)
  @HttpCode(OK_STATUS)
  async deleteAdminClient(@Body() body: OauthClientIdDto) {
    return await this.Oauth2ClientService.deleteClient(body);
  }
}
