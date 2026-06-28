import { Logger } from '@nestjs/common';
import axios from 'axios';
import config from './config';

interface IpGeoLookupResponse {
  ip: string;
  countryCode?: string;
  countryName?: string;
  region?: string;
  city?: string;
  source: string;
}

export class Ip2RegionService {
  private static readonly logger = new Logger(Ip2RegionService.name);

  static async search(ip: string, country?: string | string[]) {
    const fallback = this.cloudflareCountry(country);
    const serviceUrl = config.ipGeo?.serviceUrl?.trim();

    if (!serviceUrl) {
      return fallback || 'Unknown';
    }

    try {
      const response = await axios.get<IpGeoLookupResponse>(
        `${serviceUrl.replace(/\/$/, '')}/lookup`,
        {
          params: { ip },
          timeout: Number(config.ipGeo?.timeout || 800),
        },
      );
      return this.formatLocation(response.data) || fallback || 'Unknown';
    } catch (error) {
      this.logger.warn(`IP Geo 服务查询失败，已使用降级结果: ${String(error)}`);
      return fallback || 'Unknown';
    }
  }

  private static cloudflareCountry(country?: string | string[]) {
    const normalizedCountry = Array.isArray(country) ? country[0] : country;
    if (normalizedCountry && normalizedCountry !== 'XX') {
      return normalizedCountry.toUpperCase();
    }

    return '';
  }

  private static formatLocation(result: IpGeoLookupResponse) {
    const parts: string[] = [];
    const country = result.countryName || result.countryCode;

    if (country) parts.push(country);
    if (result.region && result.region !== country) parts.push(result.region);
    if (result.city && result.city !== result.region) parts.push(result.city);

    return parts.join('-');
  }
}
