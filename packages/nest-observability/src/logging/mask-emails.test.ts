import { describe, expect, it } from 'vitest';
import { maskEmails } from './mask-emails';

const mask = (msg: string) => JSON.parse(maskEmails(JSON.stringify({ msg }))).msg;

describe('maskEmails', () => {
  it.each([
    ['Sent to alice@example.com.', 'Sent to a***@example.com.'],
    ['/users/bob%40x.io', '/users/b***%40x.io'],
    ['<first.last+tag@mail.example.co.uk>', '<f***@mail.example.co.uk>'],
    ['bob@x.io,al@y.fr', 'b***@x.io,a***@y.fr'],
    ['josé@example.com', 'j***@example.com'],
    ['élodie@münchen.de', 'é***@münchen.de'],
    ["o'brien@x.io", 'o***@x.io'],
    ["email = 'bob@x.io'", "email = 'b***@x.io'"],
    ['/users/bob%2Btag%40x.io', '/users/b***%40x.io'],
    ['/users/jos%C3%A9%40x.io', '/users/j***%40x.io'],
  ])('masks the address in "%s"', (text, expected) => {
    expect(mask(text)).toBe(expected);
  });

  it.each(['at rxjs@7.8.1', 'node_modules/@nestjs/core', 'a@b'])('leaves "%s" alone', (text) => {
    expect(mask(text)).toBe(text);
  });

  it('keeps the line valid when an address follows an escaped character', () => {
    expect(mask('a\nbob@x.io')).toBe('a\nb***@x.io');
    expect(mask('a\u0001bob@x.io')).toBe('a\u0001b***@x.io');
    expect(mask('C:\\bob@x.io "bob@x.io"')).toBe('C:\\b***@x.io "b***@x.io"');
  });
});
