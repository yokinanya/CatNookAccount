import { Test, TestingModule } from '@nestjs/testing';
import { Oauth2Controller } from './oauth2.controller';
import { Oauth2Service } from './oauth2.service';
import { Oauth2ClientService } from './oauth2.client.service';

describe('Oauth2Controller', () => {
  let controller: Oauth2Controller;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [Oauth2Controller],
      providers: [
        { provide: Oauth2Service, useValue: {} },
        { provide: Oauth2ClientService, useValue: {} },
      ],
    }).compile();

    controller = module.get<Oauth2Controller>(Oauth2Controller);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
