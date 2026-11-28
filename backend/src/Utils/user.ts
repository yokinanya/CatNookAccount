import { serialize } from '@mikro-orm/core';
import { User } from '@/entities/User';

export interface AuthDevice {
  credentialID: string;
  credentialPublicKey: string;
  counter: number;
  transports?: string[];
}

export function parseAuthDevices(authDevice?: string | null): AuthDevice[] {
  if (!authDevice) return [];
  const parsed = JSON.parse(authDevice) as unknown;
  if (!Array.isArray(parsed)) {
    throw new Error('用户 PassKey 数据格式损坏');
  }
  return parsed as AuthDevice[];
}

// 返回可下发给客户端的用户数据，剔除密码、验证令牌等敏感字段。
export function toPublicUserPayload(user: User) {
  const payload = serialize(user) as Record<string, any>;
  delete payload.password;
  delete payload.verifyToken;

  const devices = parseAuthDevices(user.authDevice);
  payload.authDevice = devices.length
    ? devices.map((device) => ({ credentialID: device.credentialID }))
    : null;

  return payload;
}

// 管理端使用的用户数据，保留 PassKey 原始数据但剔除密码。
export function toAdminUserPayload(user: User) {
  const payload = serialize(user) as Record<string, any>;
  delete payload.password;
  return payload;
}
