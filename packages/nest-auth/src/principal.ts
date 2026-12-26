import type { PlatformRole, TenantRole } from '@epita-adhd/contracts';

/**
 * Who a verified access token says is calling. It comes from the token alone, with no database
 * call, so it is as old as the token: a membership removed a minute ago is still here until the
 * token expires.
 */
export interface AuthenticatedPrincipal {
  userId: string;
  platformRole: PlatformRole;
  /** The user's role in each tenant they belong to, by tenant ID. */
  memberships: Readonly<Record<string, TenantRole>>;
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthenticatedPrincipal;
  }
}
