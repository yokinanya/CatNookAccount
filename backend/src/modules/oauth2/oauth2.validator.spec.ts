import { isAllowedRedirectUri, parseRedirectUriList } from './oauth2.validator';

describe('OAuth2 redirect uri validation', () => {
  it('accepts https callbacks', () => {
    expect(isAllowedRedirectUri('https://client.example.com/cb')).toBe(true);
    expect(isAllowedRedirectUri('https://client.example.com/cb?x=1')).toBe(
      true,
    );
  });

  it('accepts loopback http callbacks for local development', () => {
    expect(isAllowedRedirectUri('http://localhost:3000/cb')).toBe(true);
    expect(isAllowedRedirectUri('http://127.0.0.1:3000/cb')).toBe(true);
  });

  it('rejects script and data urls', () => {
    expect(isAllowedRedirectUri('javascript:alert(1)')).toBe(false);
    expect(isAllowedRedirectUri('data:text/html,<script>1</script>')).toBe(
      false,
    );
    expect(isAllowedRedirectUri('vbscript:msgbox(1)')).toBe(false);
  });

  it('rejects plain http for non loopback hosts', () => {
    expect(isAllowedRedirectUri('http://client.example.com/cb')).toBe(false);
  });

  it('rejects urls carrying credentials or invalid input', () => {
    expect(isAllowedRedirectUri('https://user:pass@client.example.com/cb')).toBe(
      false,
    );
    expect(isAllowedRedirectUri('not a url')).toBe(false);
    expect(isAllowedRedirectUri('')).toBe(false);
  });

  it('parses both json arrays and newline separated lists', () => {
    expect(
      parseRedirectUriList('["https://a.example.com/cb"]'),
    ).toEqual(['https://a.example.com/cb']);
    expect(
      parseRedirectUriList('https://a.example.com/cb\nhttps://b.example.com/cb'),
    ).toEqual(['https://a.example.com/cb', 'https://b.example.com/cb']);
    expect(parseRedirectUriList('')).toEqual([]);
    expect(parseRedirectUriList('["broken"')).toBeNull();
  });
});
