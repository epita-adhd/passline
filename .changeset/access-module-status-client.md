---
'@epita-adhd/nest-auth': minor
---

Add `AccessModule.forRoot({ identityUrl })` and `StatusClient`, for any service that guards its routes. `StatusClient.lookup({ userId, tenantId? })` asks identity's `GET /statuses` whether a user and the tenant a request names are usable, through `ApiRequestService`. It never lets a request through by default: a failure of identity, an answer that is not a status, or an answer with no status for the tenant that was asked about fails with 503. `@epita-adhd/nest-transport` is a new peer dependency, and it must be built before `nest-auth`.
