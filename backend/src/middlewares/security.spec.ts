import type { NextFunction, Request, Response } from 'express';
import { createCors, createOriginGuard } from './security';

const ALLOWED_ORIGIN = 'https://account.example.com';

function createResponse() {
  const res = {
    headers: {} as Record<string, string>,
    statusCode: 200,
    setHeader: jest.fn(),
    status: jest.fn(),
    json: jest.fn(),
    end: jest.fn(),
  };

  res.setHeader.mockImplementation((key: string, value: string) => {
    res.headers[key] = value;
    return res;
  });
  res.status.mockImplementation((code: number) => {
    res.statusCode = code;
    return res;
  });
  res.json.mockImplementation(() => res);
  res.end.mockImplementation(() => res);

  return res as unknown as Response & typeof res;
}

function createRequest(overrides: Partial<Request> = {}) {
  return {
    method: 'POST',
    path: '/api/user/update/name',
    headers: {},
    ...overrides,
  } as unknown as Request;
}

describe('createOriginGuard', () => {
  const guard = createOriginGuard([ALLOWED_ORIGIN]);
  let next: jest.MockedFunction<NextFunction>;

  beforeEach(() => {
    next = jest.fn();
  });

  it('allows safe methods without an origin header', () => {
    guard(createRequest({ method: 'GET', headers: {} }), createResponse(), next);
    expect(next).toHaveBeenCalled();
  });

  it('rejects state changing requests without origin or referer', () => {
    const res = createResponse();
    guard(createRequest({ headers: {} }), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(403);
  });

  it('rejects state changing requests from unknown origins', () => {
    const res = createResponse();
    guard(
      createRequest({ headers: { origin: 'https://evil.example.com' } }),
      res,
      next,
    );

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(403);
  });

  it('allows state changing requests from an allowed origin', () => {
    guard(
      createRequest({ headers: { origin: ALLOWED_ORIGIN } }),
      createResponse(),
      next,
    );

    expect(next).toHaveBeenCalled();
  });

  it('falls back to the referer header', () => {
    guard(
      createRequest({
        headers: { referer: `${ALLOWED_ORIGIN}/user/info` },
      }),
      createResponse(),
      next,
    );

    expect(next).toHaveBeenCalled();
  });

  it('exempts oauth2 token endpoints that use client credentials', () => {
    guard(
      createRequest({ path: '/api/oauth2/token', headers: {} }),
      createResponse(),
      next,
    );

    expect(next).toHaveBeenCalled();
  });
});

describe('createCors', () => {
  it('echoes allowed origins with credentials', () => {
    const res = createResponse();
    createCors([ALLOWED_ORIGIN])(
      createRequest({ method: 'GET', headers: { origin: ALLOWED_ORIGIN } }),
      res,
      jest.fn(),
    );

    expect(res.headers['Access-Control-Allow-Origin']).toBe(ALLOWED_ORIGIN);
    expect(res.headers['Access-Control-Allow-Credentials']).toBe('true');
  });

  it('does not expose credentials to unknown origins', () => {
    const res = createResponse();
    createCors([ALLOWED_ORIGIN])(
      createRequest({ method: 'GET', headers: { origin: 'https://evil.test' } }),
      res,
      jest.fn(),
    );

    expect(res.headers['Access-Control-Allow-Origin']).toBeUndefined();
    expect(res.headers['Vary']).toBe('Origin');
  });
});
