import { HttpStatus } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { Oauth2ExceptionFilter, Oauth2HttpException } from './oauth2.exception';

const ASCII_ONLY = /^[\x20-\x7E]*$/;

function createHost(path: string) {
  const response = {
    setHeader: jest.fn(),
    status: jest.fn(),
    json: jest.fn(),
  };
  response.status.mockImplementation(() => response);

  const request = { path };

  const host = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;

  return { host, response };
}

describe('Oauth2ExceptionFilter', () => {
  const filter = new Oauth2ExceptionFilter();

  it('never writes non-ASCII characters into WWW-Authenticate', () => {
    const { host, response } = createHost('/api/oauth2/userinfo');

    filter.catch(
      new Oauth2HttpException(
        'invalid_token',
        'access_token 无效或已过期',
        HttpStatus.UNAUTHORIZED,
      ),
      host,
    );

    expect(response.setHeader).toHaveBeenCalledTimes(1);
    const [name, value] = response.setHeader.mock.calls[0];
    expect(name).toBe('WWW-Authenticate');
    expect(ASCII_ONLY.test(value)).toBe(true);
    expect(value).toContain('error="invalid_token"');
  });

  it('keeps the localized description in the JSON body', () => {
    const { host, response } = createHost('/api/oauth2/userinfo');

    filter.catch(
      new Oauth2HttpException(
        'invalid_token',
        '账号已被封禁',
        HttpStatus.UNAUTHORIZED,
      ),
      host,
    );

    expect(response.status).toHaveBeenCalledWith(HttpStatus.UNAUTHORIZED);
    expect(response.json).toHaveBeenCalledWith({
      error: 'invalid_token',
      error_description: '账号已被封禁',
    });
  });
});
