---
'@epita-adhd/contracts': minor
'@epita-adhd/nest-observability': minor
'@epita-adhd/nest-auth': minor
'@epita-adhd/nest-tenancy': minor
'@epita-adhd/nest-transport': minor
---

Give errors a code clients can switch on. `contracts` has `ERROR_CODE` and `errorCodeSchema` (`missing_credentials`, `invalid_credentials`, `invalid_token`, `missing_refresh_token`, `tenant_required`, `invalid_tenant_id`, `service_unavailable`, `service_timeout`) and an optional `code` on `ProblemDetails`. The `ProblemDetailsFilter` of `nest-observability` sets `code` from the `errorCode` in the body of the exception, and leaves out a value that is not on the list. `nest-auth` exports the `invalidCredentials()` and `invalidToken()` errors. `nest-tenancy` and `nest-transport` throw their errors with a code, and `ApiRequestService` keeps the code of an error from another service.
