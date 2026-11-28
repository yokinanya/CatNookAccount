import { HttpException, HttpStatus } from '@nestjs/common';

const DEFAULT_MAX_FAILURES = 10;
const DEFAULT_WINDOW_MS = 15 * 60 * 1000;
const PRUNE_THRESHOLD = 5_000;

interface FailureRecord {
  count: number;
  firstAt: number;
}

/**
 * 进程内的登录失败计数。用于在限流之外按账号维度阻断暴力破解。
 * 单实例部署足够；多实例部署需要换成共享存储。
 */
export class LoginThrottle {
  private readonly failures = new Map<string, FailureRecord>();

  constructor(
    private readonly maxFailures = DEFAULT_MAX_FAILURES,
    private readonly windowMs = DEFAULT_WINDOW_MS,
  ) {}

  assertAllowed(key: string, now = Date.now()) {
    const record = this.failures.get(key);
    if (!record || now - record.firstAt > this.windowMs) return;

    if (record.count >= this.maxFailures) {
      const waitMinutes = Math.ceil(
        (this.windowMs - (now - record.firstAt)) / 60_000,
      );
      throw new HttpException(
        `登录失败次数过多，请 ${waitMinutes} 分钟后再试`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  recordFailure(key: string, now = Date.now()) {
    this.prune(now);
    const record = this.failures.get(key);

    if (!record || now - record.firstAt > this.windowMs) {
      this.failures.set(key, { count: 1, firstAt: now });
      return;
    }

    record.count += 1;
  }

  reset(key: string) {
    this.failures.delete(key);
  }

  private prune(now: number) {
    if (this.failures.size < PRUNE_THRESHOLD) return;

    for (const [key, record] of this.failures) {
      if (now - record.firstAt > this.windowMs) {
        this.failures.delete(key);
      }
    }
  }
}
