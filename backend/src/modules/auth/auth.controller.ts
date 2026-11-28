import { HttpCode, Post, Body, Controller, Req, Session } from '@nestjs/common';
import { RateLimit } from 'nestjs-rate-limiter';
import type { Request } from 'express';
import type { AppSession } from '@/types/session';
import { AuthService } from './auth.service';
import { AuthPasskeyService } from './auth.passkey.service';
import { AuthMailService } from './auth.mail.service';
import { MailerService } from '@/services/mailer';
import {
  CheckUsernameDto,
  EmailDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
  SendEmailCodeDto,
  SendEmailLinkDto,
  UsernameDto,
  VerifyAuthenticationDto,
} from './auth.dto';

const MAIL_SEND_POINTS = 1;
const MAIL_SEND_DURATION_SECONDS = 60;
const LOOKUP_POINTS = 30;
const LOOKUP_DURATION_SECONDS = 60;
const CREDENTIAL_POINTS = 10;
const CREDENTIAL_DURATION_SECONDS = 60;
const OK_STATUS = 200;

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly passkeyService: AuthPasskeyService,
    private readonly authMailService: AuthMailService,
    private readonly mailerService: MailerService,
  ) {}

  @Post('login')
  @HttpCode(OK_STATUS)
  login(@Body() body: LoginDto, @Req() req: Request) {
    return this.authService.login(req, body);
  }

  @Post('register')
  @HttpCode(OK_STATUS)
  register(
    @Session() session: AppSession,
    @Body() body: RegisterDto,
  ) {
    return this.authService.register(session, body);
  }

  @Post('logout')
  @HttpCode(OK_STATUS)
  logout(@Session() session: AppSession) {
    return this.authService.logout(session);
  }

  // 检查邮箱占用
  @RateLimit({
    keyPrefix: 'checkEmail',
    points: LOOKUP_POINTS,
    duration: LOOKUP_DURATION_SECONDS,
  })
  @Post('checkEmail')
  @HttpCode(OK_STATUS)
  checkEmail(@Body() body: EmailDto) {
    return this.authService.checkEmail(body);
  }

  // 检查用户名占用
  @RateLimit({
    keyPrefix: 'checkUserName',
    points: LOOKUP_POINTS,
    duration: LOOKUP_DURATION_SECONDS,
  })
  @Post('checkUserName')
  @HttpCode(OK_STATUS)
  checkUserName(@Body() body: CheckUsernameDto) {
    return this.authService.checkUserName(body);
  }

  // 发送邮箱验证码
  @RateLimit({
    keyPrefix: 'sendEmailCode',
    points: MAIL_SEND_POINTS,
    duration: MAIL_SEND_DURATION_SECONDS,
    blockDuration: MAIL_SEND_DURATION_SECONDS,
  })
  @Post('sendEmailCode')
  @HttpCode(OK_STATUS)
  async sendVerificationEmailCode(
    @Session() session: AppSession,
    @Body() body: SendEmailCodeDto,
  ) {
    const mail = await this.authMailService.createCode(
      session,
      body.email,
      body.type,
    );
    await this.mailerService.send(mail);
    return { msg: '邮件发送成功' };
  }

  // 发送邮箱验证地址
  @RateLimit({
    keyPrefix: 'sendEmailLink',
    points: MAIL_SEND_POINTS,
    duration: MAIL_SEND_DURATION_SECONDS,
    blockDuration: MAIL_SEND_DURATION_SECONDS,
  })
  @Post('sendEmailLink')
  @HttpCode(OK_STATUS)
  async sendVerificationEmail(@Body() body: SendEmailLinkDto) {
    // 邮箱未注册时同样返回成功提示，避免被用于枚举账号
    const mail = await this.authMailService.createLink(body.email, body.type);
    if (mail) await this.mailerService.send(mail);
    return { msg: '邮件发送成功' };
  }

  // 重置密码
  @RateLimit({
    keyPrefix: 'resetPassword',
    points: CREDENTIAL_POINTS,
    duration: CREDENTIAL_DURATION_SECONDS,
  })
  @Post('reset')
  @HttpCode(OK_STATUS)
  resetPassword(@Body() body: ResetPasswordDto) {
    return this.authMailService.resetPassword(body.code, body.password);
  }

  // 生成 WebAuthn 配置项
  @RateLimit({
    keyPrefix: 'passkeyOptions',
    points: CREDENTIAL_POINTS,
    duration: CREDENTIAL_DURATION_SECONDS,
  })
  @Post('registrationOptions')
  @HttpCode(OK_STATUS)
  genAuthOpt(
    @Session() session: AppSession,
    @Body() body: UsernameDto,
  ) {
    return this.passkeyService.generateOptions(session, body.username);
  }

  // 验证 WebAuthn 配置项
  @RateLimit({
    keyPrefix: 'passkeyVerify',
    points: CREDENTIAL_POINTS,
    duration: CREDENTIAL_DURATION_SECONDS,
  })
  @Post('verifyRegistration')
  @HttpCode(OK_STATUS)
  vRegOpt(
    @Session() session: AppSession,
    @Req() req: Request,
    @Body() body: VerifyAuthenticationDto,
  ) {
    return this.passkeyService.verify(session, req, body);
  }
}
