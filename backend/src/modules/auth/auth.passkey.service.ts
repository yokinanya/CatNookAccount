import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { EntityManager, EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import type { Request } from 'express';
import type { AppSession } from '@/types/session';
import {
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import type {
  GenerateAuthenticationOptionsOpts,
  VerifiedAuthenticationResponse,
  VerifyAuthenticationResponseOpts,
} from '@simplewebauthn/server';
import { isoBase64URL, isoUint8Array } from '@simplewebauthn/server/helpers';
import type { AuthenticationResponseJSON } from '@simplewebauthn/types';
import { User } from '@/entities/User';
import { base64ToUint8Array } from '@/Utils';
import { AuthDevice, parseAuthDevices } from '@/Utils/user';
import config from '@/services/config';
import { AuthService } from './auth.service';

const CHALLENGE_TIMEOUT_MS = 60_000;
const CREDENTIAL_NOT_FOUND = -1;

@Injectable()
export class AuthPasskeyService {
  constructor(
    private readonly authService: AuthService,
    @InjectRepository(User)
    private readonly userRepository: EntityRepository<User>,
    private readonly em: EntityManager,
  ) {}

  // 生成 WebAuthn 认证参数
  async generateOptions(session: AppSession, username: string) {
    const user = await this.authService.findUserByUsernameOrEmail(username);
    const devices = parseAuthDevices(user.authDevice);

    const opts: GenerateAuthenticationOptionsOpts = {
      timeout: CHALLENGE_TIMEOUT_MS,
      allowCredentials: devices.map((device) => ({
        id: base64ToUint8Array(device.credentialID),
        type: 'public-key',
        transports: device.transports as any,
      })),
      userVerification: 'required',
      rpID: config.webAuthn.rpID,
    };

    const options = await generateAuthenticationOptions(opts);
    session.NyaChallenge = options.challenge;
    session._uname = user.username;

    return { msg: '获取成功', data: options };
  }

  // 校验 WebAuthn 认证结果
  async verify(
    session: AppSession,
    req: Request,
    body: AuthenticationResponseJSON,
  ) {
    const username = session._uname;
    const challenge = session.NyaChallenge;
    if (!username || !challenge) {
      throw new HttpException('请先获取登录挑战', HttpStatus.BAD_REQUEST);
    }

    const user = await this.authService.findUserByUsernameOrEmail(username);
    const devices = parseAuthDevices(user.authDevice);
    const deviceIndex = this.findDeviceIndex(devices, body.rawId);
    if (deviceIndex === CREDENTIAL_NOT_FOUND) {
      throw new HttpException('非法的验证器', HttpStatus.UNAUTHORIZED);
    }

    const device = devices[deviceIndex];
    const verification = await this.verifyResponse(body, challenge, device);

    session.NyaChallenge = undefined;
    session._uname = undefined;

    if (!verification.verified) {
      throw new HttpException('验证失败', HttpStatus.UNAUTHORIZED);
    }

    await this.persistCounter(user, devices, deviceIndex, verification);
    return await this.authService.loginInfo(req, user);
  }

  private findDeviceIndex(devices: AuthDevice[], rawId: string) {
    const credentialId = isoBase64URL.toBuffer(rawId);
    return devices.findIndex((device) =>
      isoUint8Array.areEqual(
        base64ToUint8Array(device.credentialID),
        credentialId,
      ),
    );
  }

  private async verifyResponse(
    body: AuthenticationResponseJSON,
    challenge: string,
    device: AuthDevice,
  ): Promise<VerifiedAuthenticationResponse> {
    const opts: VerifyAuthenticationResponseOpts = {
      response: body,
      expectedChallenge: challenge,
      expectedOrigin: config.webAuthn.expectedOrigin,
      expectedRPID: config.webAuthn.rpID,
      authenticator: {
        credentialID: base64ToUint8Array(device.credentialID),
        credentialPublicKey: base64ToUint8Array(device.credentialPublicKey),
        counter: device.counter,
      },
      requireUserVerification: true,
    };

    try {
      return await verifyAuthenticationResponse(opts);
    } catch (error) {
      throw new HttpException(
        `验证失败：${(error as Error).message}`,
        HttpStatus.UNAUTHORIZED,
      );
    }
  }

  // 保存新的签名计数器，否则无法检测验证器被克隆
  private async persistCounter(
    user: User,
    devices: AuthDevice[],
    deviceIndex: number,
    verification: VerifiedAuthenticationResponse,
  ) {
    const newCounter = verification.authenticationInfo?.newCounter;
    if (typeof newCounter !== 'number') return;

    devices[deviceIndex].counter = newCounter;
    user.authDevice = JSON.stringify(devices);
    await this.em.flush();
  }
}
