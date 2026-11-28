import { HttpException } from '@nestjs/common';
import { LoginThrottle } from './auth.throttle';

const MAX_FAILURES = 3;
const WINDOW_MS = 60_000;

describe('LoginThrottle', () => {
  let throttle: LoginThrottle;

  beforeEach(() => {
    throttle = new LoginThrottle(MAX_FAILURES, WINDOW_MS);
  });

  it('allows requests under the failure limit', () => {
    throttle.recordFailure('alice');
    throttle.recordFailure('alice');

    expect(() => throttle.assertAllowed('alice')).not.toThrow();
  });

  it('blocks once the failure limit is reached', () => {
    for (let i = 0; i < MAX_FAILURES; i++) throttle.recordFailure('alice');

    expect(() => throttle.assertAllowed('alice')).toThrow(HttpException);
  });

  it('resets after a successful login', () => {
    for (let i = 0; i < MAX_FAILURES; i++) throttle.recordFailure('alice');
    throttle.reset('alice');

    expect(() => throttle.assertAllowed('alice')).not.toThrow();
  });

  it('forgets failures outside the window', () => {
    const base = Date.now();
    for (let i = 0; i < MAX_FAILURES; i++) {
      throttle.recordFailure('alice', base);
    }

    expect(() => throttle.assertAllowed('alice', base + WINDOW_MS + 1)).not.toThrow();
  });
});
