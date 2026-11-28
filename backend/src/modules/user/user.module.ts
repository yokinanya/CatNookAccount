import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { UserController } from './user.controller';
import { UserService } from './user.service';
import { UserAdminController } from './user.admin.controller';
import { UserAdminService } from './user.admin.service';
import { UserPasskeyService } from './user.passkey.service';
import { AuthModule } from '@/modules/auth/auth.module';
import { User } from '@/entities/User';
import { UserIp } from '@/entities/UserIp';

@Module({
  imports: [MikroOrmModule.forFeature([User, UserIp]), AuthModule],
  controllers: [UserController, UserAdminController],
  providers: [UserService, UserAdminService, UserPasskeyService],
})
export class UserModule {}
