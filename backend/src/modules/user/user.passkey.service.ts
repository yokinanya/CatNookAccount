import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager, EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import type { AppSession } from '@/types/session';
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import type {
  GenerateRegistrationOptionsOpts,
  VerifiedRegistrationResponse,
  VerifyRegistrationResponseOpts,
} from '@simplewebauthn/server';
import { User } from '@/entities/User';
import { base64ToUint8Array, uint8ArrayToBase64 } from '@/Utils';
import { AuthDevice, parseAuthDevices } from '@/Utils/user';
import config from '@/services/config';
import { DeleteWanDto, VerifyRegistrationDto } from './user.dto';

const REGISTRATION_TIMEOUT_MS = 100_000;
const SUPPORTED_ALGORITHM_IDS = [-7, -257];
const MAX_PASSKEYS_PER_USER = 10;

@Injectable()
export class UserPasskeyService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: EntityRepository<User>,
    private readonly em: EntityManager,
  ) {}

  // 生成 PassKey 注册参数
  async genRegOpt(session: AppSession) {
    const user = await this.getOwnUser(session.uid);
    const devices = parseAuthDevices(user.authDevice);

    const opts: GenerateRegistrationOptionsOpts = {
      rpName: config.webAuthn.rpName,
      rpID: config.webAuthn.rpID,
      userID: String(user.id),
      userName: user.username,
      timeout: REGISTRATION_TIMEOUT_MS,
      attestationType: 'none',
      excludeCredentials: devices.map((device) => ({
        id: base64ToUint8Array(device.credentialID),
        type: 'public-key',
        transports: device.transports as any,
      })),
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'required',
      },
      supportedAlgorithmIDs: SUPPORTED_ALGORITHM_IDS,
    };

    const options = await generateRegistrationOptions(opts);
    session.NyaChallenge = options.challenge;

    return { msg: '获取成功', data: options };
  }

  // 校验 PassKey 注册结果
  async verifyRegistration(session: AppSession, body: VerifyRegistrationDto) {
    const user = await this.getOwnUser(session.uid);
    const challenge = session.NyaChallenge;
    if (!challenge) {
      throw new HttpException('请先获取注册挑战', HttpStatus.BAD_REQUEST);
    }

    const verification = await this.verifyResponse(body, challenge);
    session.NyaChallenge = undefined;

    if (!verification.verified || !verification.registrationInfo) {
      throw new HttpException('验证失败', HttpStatus.BAD_REQUEST);
    }

    const devices = parseAuthDevices(user.authDevice);
    await this.appendDevice(user, devices, verification, body);
    return { msg: '验证成功', data: { verified: true } };
  }

  // 删除单个 PassKey
  async deleteDevice(session: AppSession, body: DeleteWanDto) {
    const user = await this.getOwnUser(session.uid);
    const devices = parseAuthDevices(user.authDevice);
    const remaining = devices.filter(
      (device) => device.credentialID !== body.credentialID,
    );

    if (remaining.length === devices.length) {
      throw new BadRequestException('未找到该 PassKey');
    }

    user.authDevice = remaining.length ? JSON.stringify(remaining) : undefined;
    await this.em.flush();

    return { msg: '删除成功' };
  }

  // 删除全部 PassKey
  async deleteAllDevices(session: AppSession) {
    const user = await this.getOwnUser(session.uid);
    user.authDevice = undefined;
    await this.em.flush();

    return { msg: '删除成功' };
  }

  private async appendDevice(
    user: User,
    devices: AuthDevice[],
    verification: VerifiedRegistrationResponse,
    body: VerifyRegistrationDto,
  ) {
    const { credentialPublicKey, credentialID, counter } =
      verification.registrationInfo;
    const credentialId = uint8ArrayToBase64(credentialID);

    if (devices.some((device) => device.credentialID === credentialId)) {
      throw new HttpException('该验证器已绑定', HttpStatus.CONFLICT);
    }
    if (devices.length >= MAX_PASSKEYS_PER_USER) {
      throw new HttpException('PassKey 数量已达上限', HttpStatus.CONFLICT);
    }

    devices.push({
      credentialPublicKey: uint8ArrayToBase64(credentialPublicKey),
      credentialID: credentialId,
      counter,
      transports: body.response.transports,
    });

    user.authDevice = JSON.stringify(devices);
    await this.em.flush();
  }

  private async verifyResponse(
    body: VerifyRegistrationDto,
    challenge: string,
  ): Promise<VerifiedRegistrationResponse> {
    const opts: VerifyRegistrationResponseOpts = {
      response: body,
      expectedChallenge: challenge,
      expectedOrigin: config.webAuthn.expectedOrigin,
      expectedRPID: config.webAuthn.rpID,
      requireUserVerification: true,
    };

    try {
      return await verifyRegistrationResponse(opts);
    } catch (error) {
      throw new HttpException(
        `验证失败：${(error as Error).message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  private async getOwnUser(uid?: number) {
    if (typeof uid !== 'number') {
      throw new HttpException('请先登录', HttpStatus.UNAUTHORIZED);
    }

    const user = await this.userRepository.findOne({ id: uid });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }
}
