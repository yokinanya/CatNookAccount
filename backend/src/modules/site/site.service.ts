import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import { Site } from 'src/entities/Site';
import { User } from 'src/entities/User';
import { OauthClient } from '@/entities/OauthClient';
import { DailyStatistic } from 'src/entities/DailyStatistic';
import { SiteOptionsDto } from './site.dto';

const STATISTIC_DAYS = 7;

@Injectable()
export class SiteService {
  constructor(private readonly em: EntityManager) {}

  // 获取所有站点配置
  async options() {
    const records = await this.em.find(Site, {});
    return { msg: '获取成功', data: records };
  }

  // 更新配置信息
  async update_(body: SiteOptionsDto) {
    const site = await this.em.findOne(Site, { id: body.id });
    if (!site) {
      throw new BadRequestException('发生了未知错误，请联系网站管理员');
    }

    site.note = body.note;
    site.value = body.value;
    // updatedAt 由实体的 onUpdate 钩子自动维护
    await this.em.flush();

    return { msg: '更新成功' };
  }

  // 获取统计数据
  async getStatistic() {
    const [oauthClientsCount, userCount] = await Promise.all([
      this.em.count(OauthClient),
      this.em.count(User),
    ]);

    const statistics = await this.em.find(
      DailyStatistic,
      {},
      { orderBy: { date: 'DESC' }, limit: STATISTIC_DAYS },
    );

    const dailyRegStatistics = statistics
      .slice()
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .reduce(
        (acc, entry) => {
          acc.date.push(new Date(entry.date).toLocaleDateString());
          acc.count.push(entry.count);
          return acc;
        },
        { date: [] as string[], count: [] as number[] },
      );

    return {
      msg: '获取成功',
      data: {
        oauth_clients: oauthClientsCount.toString(),
        user: userCount.toString(),
        dailyRegStatistics,
      },
    };
  }
}
