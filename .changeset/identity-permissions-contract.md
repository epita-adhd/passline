---
'@epita-adhd/contracts': minor
---

Add the permission list and what each role may do. `PERMISSIONS`, `permissionSchema` and the `Permission` type (`resource:action`, such as `booking:view`), `PLATFORM_ROLE_PERMISSIONS` and `TENANT_ROLE_PERMISSIONS` (the permissions of each platform role and tenant role), and `permissionsFor(platformRole, tenantRole?)` (what a user may do in a tenant).
