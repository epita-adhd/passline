export { AccessModule } from './access.module';
export type { AccessModuleOptions } from './access.module';
export {
  getAccessRequirements,
  AnyAuthenticatedUser,
  RequireAllPermissions,
  RequireAnyRole,
} from './access-requirements';
export type { AccessRequirements, Role } from './access-requirements';
export { AccessGuard } from './access.guard';
export { IdentityHeadersInterceptor } from './identity-headers.interceptor';
export { StatusClient } from './status-client';
