import { Test, TestingModule } from '@nestjs/testing';
import { EntityManager } from '@mikro-orm/core';
import { AuthService } from './auth.service';
import { AuthMailService } from './auth.mail.service';

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: EntityManager, useValue: {} },
        { provide: AuthMailService, useValue: {} },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should reject reserved usernames on registration', () => {
    expect(() => service['assertUsernameAllowed']('administrator')).toThrow(
      '禁止该用户名',
    );
  });

  it('should reject usernames outside the allowed pattern', () => {
    expect(() => service['assertUsernameAllowed']('bad name!')).toThrow(
      '用户名或密码不符合规范',
    );
  });
});
