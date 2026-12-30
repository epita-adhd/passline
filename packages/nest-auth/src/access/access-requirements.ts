import type { Permission, PlatformRole, TenantRole } from '@epita-adhd/contracts';
import { SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';

const ROLES_KEY = 'passline:roles';
const PERMISSIONS_KEY = 'passline:permissions';
const ANY_AUTHENTICATED_USER_KEY = 'passline:any-authenticated-user';

export type Role = PlatformRole | TenantRole;

export interface AccessRequirements {
  roles: readonly Role[];
  permissions: readonly Permission[];
}

/**
 * The caller must have one of these roles (any of). A role is the user's platform role, or their
 * role in the tenant of the request. `@RequireAnyRole()` only records what the route asks: a guard
 * decides. On a handler it replaces what the controller asked, it does not add to it.
 *
 * @example
 * @RequireAnyRole('admin', 'organizer')
 */
export const RequireAnyRole = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/**
 * The caller must have every one of these permissions (all of), as `permissionsFor` works them out
 * from the token. A permission does not say on which rows: that is checked separately. On a
 * handler it replaces what the controller asked, it does not add to it.
 *
 * @example
 * @RequireAllPermissions('event:update', 'event:publish')
 */
export const RequireAllPermissions = (...permissions: Permission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

/**
 * Any signed-in, active user may call the route, whatever their roles. A private route that asks
 * for nothing is refused, so a route that really is open to everyone who is signed in says so
 * with this. It does not relax `@RequireAnyRole` or `@RequireAllPermissions` on the same route.
 */
export const AnyAuthenticatedUser = () => SetMetadata(ANY_AUTHENTICATED_USER_KEY, true);

export function allowsAnyAuthenticatedUser(
  reflector: Reflector,
  context: ExecutionContext
): boolean {
  return (
    reflector.getAllAndOverride<boolean | undefined>(ANY_AUTHENTICATED_USER_KEY, [
      context.getHandler(),
      context.getClass(),
    ]) ?? false
  );
}

export function getAccessRequirements(
  reflector: Reflector,
  context: ExecutionContext
): AccessRequirements {
  const targets = [context.getHandler(), context.getClass()];
  return {
    roles: reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, targets) ?? [],
    permissions:
      reflector.getAllAndOverride<Permission[] | undefined>(PERMISSIONS_KEY, targets) ?? [],
  };
}
