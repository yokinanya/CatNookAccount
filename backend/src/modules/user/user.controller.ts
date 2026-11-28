import {
  Controller,
  HttpCode,
  UseGuards,
  Session,
  Put,
  Body,
  Get,
  Delete,
  Post,
  Query,
} from '@nestjs/common';
import type { AppSession } from '@/types/session';
import { UserService as UserServices } from './user.service';
import { UserAdminService as UserAdminServices } from './user.admin.service';
import { UserPasskeyService } from './user.passkey.service';
import { CheckAuthGuard } from 'src/guards/permission';
import {
  DeleteWanDto,
  LoginLogDto,
  UpdateApikeyDto,
  UpdateEmailDto,
  UpdateNameDto,
  UpdatePasswordDto,
  VerifyRegistrationDto,
} from './user.dto';

const OK_STATUS = 200;

@Controller('user')
@UseGuards(CheckAuthGuard)
export class UserController {
  constructor(
    readonly UserService: UserServices,
    readonly UserAdminService: UserAdminServices,
    readonly PasskeyService: UserPasskeyService,
  ) {}

  // 用户信息
  @Get('info')
  @HttpCode(OK_STATUS)
  info(@Session() session: AppSession) {
    return this.UserService.info(session);
  }

  // 更新用户名
  @Put('update/name')
  @HttpCode(OK_STATUS)
  updateName(
    @Session() session: AppSession,
    @Body() body: UpdateNameDto,
  ) {
    return this.UserService.updateName(session, body);
  }

  // 更新邮箱
  @Put('update/email')
  @HttpCode(OK_STATUS)
  updateEmail(
    @Session() session: AppSession,
    @Body() body: UpdateEmailDto,
  ) {
    return this.UserService.updateEmail(session, body);
  }

  // 更新密码
  @Put('update/password')
  @HttpCode(OK_STATUS)
  updatePassword(
    @Session() session: AppSession,
    @Body() body: UpdatePasswordDto,
  ) {
    return this.UserService.updatePassword(session, body);
  }

  // 更新 Apikey
  @Put('update/apikey')
  @HttpCode(OK_STATUS)
  updateApikey(
    @Session() session: AppSession,
    @Body() body: UpdateApikeyDto,
  ) {
    return this.UserService.updateApikey(session, body);
  }

  // 生成 PassKey 注册配置项
  @Get('registrationOptions')
  @HttpCode(OK_STATUS)
  genRegOpt(@Session() session: AppSession) {
    return this.PasskeyService.genRegOpt(session);
  }

  // 验证 PassKey 注册结果
  @Post('verifyRegistration')
  @HttpCode(OK_STATUS)
  verifyRegistration(
    @Session() session: AppSession,
    @Body() body: VerifyRegistrationDto,
  ) {
    return this.PasskeyService.verifyRegistration(session, body);
  }

  // 删除 PassKey
  @Delete('deleteRegistration')
  @HttpCode(OK_STATUS)
  deleteRegistration(
    @Session() session: AppSession,
    @Body() body: DeleteWanDto,
  ) {
    return this.PasskeyService.deleteDevice(session, body);
  }

  // 登录日志
  @Get('loginLogs')
  @HttpCode(OK_STATUS)
  loginLog(
    @Session() session: AppSession,
    @Query() query: LoginLogDto,
  ) {
    return this.UserService.loginLog(session, query);
  }
}
