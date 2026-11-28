import {
  Controller,
  HttpCode,
  UseGuards,
  Param,
  ParseIntPipe,
  Put,
  Query,
  Body,
  Get,
  Delete,
} from '@nestjs/common';
import { CheckAuthGuard, isAdmin } from 'src/guards/permission';
import { UserController } from './user.controller';
import {
  DeleteUserAdminDto,
  LoginLogDto,
  UpdateUserAdminDto,
  UserListDto,
} from './user.dto';

const OK_STATUS = 200;

@Controller('user')
@UseGuards(CheckAuthGuard)
@UseGuards(isAdmin)
export class UserAdminController extends UserController {
  // 根据UID获取
  @Get('info/:uid')
  @HttpCode(OK_STATUS)
  info_(@Param('uid', ParseIntPipe) uid: number) {
    return this.UserService.info_(uid);
  }

  // 用户列表
  @Get('list')
  @HttpCode(OK_STATUS)
  list(@Query() query: UserListDto) {
    return this.UserAdminService.list(
      query.page,
      query.pageSize,
      query.sortBy,
      query.sortDesc,
      query.search,
    );
  }

  // 更新指定用户信息
  @Put('')
  @HttpCode(OK_STATUS)
  update_(@Body() body: UpdateUserAdminDto) {
    return this.UserAdminService.update_(body);
  }

  // 删除用户
  @Delete('')
  @HttpCode(OK_STATUS)
  delete(@Body() body: DeleteUserAdminDto) {
    return this.UserAdminService.delete(body);
  }

  // 所有用户登录日志
  @Get('admin/loginLogs')
  @HttpCode(OK_STATUS)
  _loginLog(@Query() query: LoginLogDto) {
    return this.UserAdminService.adminLoginLog(query);
  }
}
