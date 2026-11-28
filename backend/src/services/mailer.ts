import { Injectable } from '@nestjs/common';
import nodemailer from 'nodemailer';
import config from './config';
import type { MailPayload } from '@/modules/auth/auth.interface';

const MAX_POOL_CONNECTIONS = 3;
const CONNECTION_TIMEOUT_MS = 10_000;
const GREETING_TIMEOUT_MS = 10_000;
const SOCKET_TIMEOUT_MS = 20_000;

@Injectable()
export class MailerService {
  private readonly transporter: nodemailer.Transporter;

  constructor() {
    this.transporter = nodemailer.createTransport({
      host: config.smtpConfig.host,
      port: config.smtpConfig.port,
      auth: config.smtpConfig.auth,
      pool: true,
      maxConnections: MAX_POOL_CONNECTIONS,
      connectionTimeout: CONNECTION_TIMEOUT_MS,
      greetingTimeout: GREETING_TIMEOUT_MS,
      socketTimeout: SOCKET_TIMEOUT_MS,
    });
  }

  async send(mail: MailPayload) {
    await this.transporter.sendMail({
      from: config.smtpConfig.from || config.smtpConfig.auth.user,
      to: mail.to,
      subject: mail.subject,
      html: mail.html,
    });
  }
}
