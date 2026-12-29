---
'@epita-adhd/nest-auth': minor
---

Add the `@RequireAnyRole()` and `@RequireAllPermissions()` decorators, and `getAccessRequirements()` for a guard to read them. A route can ask for one of several roles (a platform role or a tenant role), and for every one of several permissions. A decorator on a handler replaces the one on its controller. They only record what a route asks: the guard that checks them is not part of this package yet.
