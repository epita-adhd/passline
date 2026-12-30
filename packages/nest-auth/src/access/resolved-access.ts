import type { PlatformRole, TenantRole } from '@epita-adhd/contracts';

export interface ResolvedAccess {
  userId: string;
  platformRole: PlatformRole;
  tenantId?: string;
  tenantRole?: TenantRole;
}

const RESOLVED_ACCESS = Symbol('passline.resolvedAccess');

export function setResolvedAccess(request: object, access: ResolvedAccess): void {
  (request as Record<symbol, ResolvedAccess>)[RESOLVED_ACCESS] = access;
}

export function getResolvedAccess(request: object): ResolvedAccess | undefined {
  return (request as Record<symbol, ResolvedAccess | undefined>)[RESOLVED_ACCESS];
}
