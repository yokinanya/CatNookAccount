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
  private static readonly cache = new Map<
    string,
    { value: string; expiresAt: number }
  >();

  static async search(ip: string, country?: string | string[]) {
    const cached = this.readCache(ip);
    if (cached) return cached;

    const fallback = this.cloudflareCountry(country);
    const serviceUrl = config.ipGeo.serviceUrl.trim();

    if (serviceUrl) {
      try {
        const response = await axios.get<IpGeoLookupResponse>(
          `${serviceUrl.replace(/\/$/, '')}/lookup`,
          {
            params: { ip },
            timeout: config.ipGeo.timeout,
          },
        );
        const location =
          this.formatLocation(response.data) || fallback || 'Unknown';
        this.writeCache(ip, location);
        return location;
      } catch (error) {
        this.logger.warn(`IP Geo 服务查询失败：${String(error)}`);
      }
    }

    const resolved = fallback || 'Unknown';
    this.writeCache(ip, resolved);
    return resolved;
  }

  private static readCache(ip: string) {
    const entry = this.cache.get(ip);
    if (!entry) return '';

    if (entry.expiresAt <= Date.now()) {
      this.cache.delete(ip);
      return '';
    }
    return entry.value;
  }

  private static writeCache(ip: string, value: string) {
    if (this.cache.size >= config.ipGeo.cacheSize) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) this.cache.delete(oldestKey);
    }

    this.cache.set(ip, {
      value,
      expiresAt: Date.now() + config.ipGeo.cacheTtlSeconds * 1000,
    });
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
