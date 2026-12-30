import {
  ERROR_CODE,
  permissionsFor,
  TENANT_ID_HEADER,
  tenantIdSchema,
  type TenantRole,
  type TenantStatus,
} from '@epita-adhd/contracts';
import { AuthenticationGuard, AuthenticationRegistry } from '@nestjs/authentication';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import { HttpAdapterHost, Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AuthenticatedPrincipal } from '../access-token/principal';
import {
  allowsAnyAuthenticatedUser,
  getAccessRequirements,
  type AccessRequirements,
} from './access-requirements';
import { setResolvedAccess } from './resolved-access';
import { StatusClient } from './status-client';

type AuthenticatedRequest = Request & { user?: AuthenticatedPrincipal | null };

/**
 * The one guard of a service that resolves who is acting and in which tenant. It is
 * the base authentication guard (the access token) plus, for every route that is not public:
 *
 * 1. `X-Tenant-Id`, when sent, must be a UUID, and the token must hold a membership in it.
 * 2. Identity must say the user is not suspended, and knows the tenant.
 * 3. The caller must have what the route asks for: `@RequireAnyRole` and `@RequireAllPermissions`,
 *    both when it has both. A route that asks for nothing is refused unless it is marked
 *    `@AnyAuthenticatedUser()`.
 *
 * A `frozen` or `disabled` tenant does not refuse the request by itself: it only limits what the
 * role in that tenant grants, through `permissionsFor`. A `disabled` tenant's role does not count
 * for `@RequireAnyRole` either.
 *
 * Register it with `APP_GUARD` in the root module, with `globalGuard: false` on
 * `AccessTokenAuthModule`, and import `AccessModule` for the `StatusClient` it needs.
 */
@Injectable()
export class AccessGuard extends AuthenticationGuard {
  constructor(
    @Inject(Reflector) private readonly reflect: Reflector,
    @Inject(HttpAdapterHost) adapterHost: HttpAdapterHost,
    @Inject(AuthenticationRegistry) registry: AuthenticationRegistry,
    @Inject(StatusClient) private readonly status: StatusClient
  ) {
    super(reflect, adapterHost, registry);
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    // Throws a 401 when the access token is missing or wrong, and skips @Public() routes
    await super.canActivate(context);

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const principal = request.user;

    // No user: a public route, which has nothing to resolve
    if (!principal) {
      return true;
    }

    const tenantId = this.namedTenant(request);
    const tenantRole = tenantId ? principal.memberships[tenantId] : undefined;

    if (tenantId && !tenantRole) {
      throw this.notAMember();
    }

    const requirements = getAccessRequirements(this.reflect, context);

    // Refused before asking identity: it needs no status to be refused
    if (
      !requirements.roles.length &&
      !requirements.permissions.length &&
      !allowsAnyAuthenticatedUser(this.reflect, context)
    ) {
      throw this.missingPermission('This route does not say who may call it');
    }

    const statuses = await this.statusesOf(principal.userId, tenantId);

    if (statuses.user === 'suspended') {
      throw new ForbiddenException({
        message: 'This account is suspended',
        errorCode: ERROR_CODE.USER_SUSPENDED,
      });
    }

    // A disabled tenant takes its role away from its members, who keep their platform role
    const roleInTenant = statuses.tenant === 'disabled' ? undefined : tenantRole;

    this.authorize(requirements, principal, tenantRole, roleInTenant, statuses.tenant);

    setResolvedAccess(request, {
      userId: principal.userId,
      platformRole: principal.platformRole,
      ...(tenantId ? { tenantId } : {}),
      ...(roleInTenant ? { tenantRole: roleInTenant } : {}),
    });

    return true;
  }

  /** Throws a 403 unless the caller has what the route asks for. */
  private authorize(
    { roles, permissions }: AccessRequirements,
    principal: AuthenticatedPrincipal,
    tenantRole: TenantRole | undefined,
    roleInTenant: TenantRole | undefined,
    tenantStatus: TenantStatus | undefined
  ) {
    if (roles.length && !roles.some((r) => r === principal.platformRole || r === roleInTenant)) {
      throw this.missingPermission('The caller does not have a role this route asks for');
    }

    const granted = permissionsFor(principal.platformRole, tenantRole, tenantStatus);

    if (!permissions.every((permission) => granted.includes(permission))) {
      throw this.missingPermission('The caller does not have a permission this route asks for');
    }
  }

  private missingPermission(message: string) {
    return new ForbiddenException({ message, errorCode: ERROR_CODE.INSUFFICIENT_PERMISSIONS });
  }

  /** The tenant the request names, which is only a claim until the memberships are checked. */
  private namedTenant(request: Request): string | undefined {
    // Node lowercases the names of incoming headers
    const received = request.headers[TENANT_ID_HEADER.toLowerCase()];

    if (received === undefined) {
      return undefined;
    }

    const parsed = tenantIdSchema.safeParse(received);

    if (!parsed.success) {
      throw new BadRequestException({
        message: `${TENANT_ID_HEADER} must be a single UUID`,
        errorCode: ERROR_CODE.INVALID_TENANT_ID,
      });
    }

    // z.uuid() accepts either case, and the memberships of the token are keyed in lowercase
    return parsed.data.toLowerCase();
  }

  /** Identity's answer. An ID it does not know is a refusal, and any other failure goes on. */
  private async statusesOf(userId: string, tenantId?: string) {
    try {
      return await this.status.lookup(tenantId ? { userId, tenantId } : { userId });
    } catch (error) {
      const code = error instanceof HttpException ? this.errorCodeOf(error) : undefined;

      if (code === ERROR_CODE.USER_NOT_FOUND) {
        throw new UnauthorizedException({
          message: 'The access token is for a user that does not exist',
          errorCode: ERROR_CODE.INVALID_TOKEN,
        });
      }

      if (code === ERROR_CODE.TENANT_NOT_FOUND) {
        throw this.notAMember();
      }

      throw error;
    }
  }

  private errorCodeOf(error: HttpException): unknown {
    const body = error.getResponse();

    return typeof body === 'object' && body !== null
      ? (body as { errorCode?: unknown }).errorCode
      : undefined;
  }

  private notAMember() {
    return new ForbiddenException({
      message: `The caller is not a member of the tenant named in ${TENANT_ID_HEADER}`,
      errorCode: ERROR_CODE.TENANT_NOT_A_MEMBER,
    });
  }
}
