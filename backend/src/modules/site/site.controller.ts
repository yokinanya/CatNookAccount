import {
  Controller,
  HttpCode,
  UseGuards,
  Put,
  Body,
  Get,
} from '@nestjs/common';
import { SiteService as SiteServices } from './site.service';
import { CheckAuthGuard, isAdmin } from 'src/guards/permission';
import { SiteOptionsDto } from './site.dto';

const OK_STATUS = 200;

@Controller('site')
@UseGuards(CheckAuthGuard)
export class SiteController {
  constructor(private readonly SiteService: SiteServices) {}

  // 获取站点配置
  @Get('options')
  @UseGuards(isAdmin)
  @HttpCode(OK_STATUS)
  list() {
    return this.SiteService.options();
  }

  // 修改站点配置
  @Put('options')
  @UseGuards(isAdmin)
  @HttpCode(OK_STATUS)
  update_(@Body() body: SiteOptionsDto) {
    return this.SiteService.update_(body);
  }

  // 获取统计数据
  @Get('statistic')
  @UseGuards(isAdmin)
  @HttpCode(OK_STATUS)
  statistic() {
    return this.SiteService.getStatistic();
  }
}
