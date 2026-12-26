import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from '@epita-adhd/contracts';
import type { IssuedTokens } from '@epita-adhd/contracts';
import type { Request, Response } from 'express';

/**
 * Reads one cookie from a raw `Cookie` header (RFC 6265 section 5.4). The first cookie of that
 * name wins. A value that is not valid percent-encoding is returned as it is.
 */
export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) {
    return undefined;
  }

  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1 || part.slice(0, separator).trim() !== name) {
      continue;
    }

    let value = part.slice(separator + 1).trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1);
    }

    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }

  return undefined;
}

/** The refresh token of a request, from its cookie. `undefined` when there is none. */
export function readRefreshToken(request: Pick<Request, 'headers'>): string | undefined {
  return readCookie(request.headers.cookie, REFRESH_TOKEN_COOKIE) || undefined;
}

export interface AuthCookieOptions {
  /** Send the cookies over https only. Turn it off only for local development over http. */
  secure: boolean;
  /**
   * Path of the refresh token cookie: the path a browser sees, not the one the gateway sees,
   * since nginx strips `/api`. It only needs to cover the routes that read the refresh token.
   */
  refreshPath: string;
}

/**
 * The attributes both cookies share. `HttpOnly` keeps them out of reach of scripts, and
 * `SameSite=Strict` keeps a request from another site from carrying them.
 */
function attributes(options: AuthCookieOptions, path: string) {
  return {
    httpOnly: true,
    secure: options.secure,
    sameSite: 'strict',
    path,
  } as const;
}

/**
 * Puts the access token and the refresh token in HttpOnly cookies. This is the only place the
 * cookie attributes are written, so a cookie is always cleared with the attributes it was set with.
 *
 * The access token cookie is sent with every request. The refresh token cookie is limited to
 * `refreshPath`, so it travels only to the routes that spend it.
 */
export function setAuthCookies(
  response: Pick<Response, 'cookie'>,
  tokens: Pick<IssuedTokens, 'accessToken' | 'refreshToken' | 'expiresIn' | 'refreshExpiresIn'>,
  options: AuthCookieOptions
): void {
  response.cookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    ...attributes(options, '/'),
    maxAge: tokens.expiresIn * 1000,
  });
  response.cookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
    ...attributes(options, options.refreshPath),
    maxAge: tokens.refreshExpiresIn * 1000,
  });
}

/** Removes both cookies. A cookie only goes away when it is cleared with the path it was set on. */
export function clearAuthCookies(
  response: Pick<Response, 'clearCookie'>,
  options: AuthCookieOptions
): void {
  response.clearCookie(ACCESS_TOKEN_COOKIE, attributes(options, '/'));
  response.clearCookie(REFRESH_TOKEN_COOKIE, attributes(options, options.refreshPath));
}
