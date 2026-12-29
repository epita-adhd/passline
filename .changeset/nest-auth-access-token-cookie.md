---
'@epita-adhd/nest-auth': minor
---

Verify the access token of identity at the gateway (ADR 0004). `AccessTokenAuthModule.forRoot({ publicKeyFile })` registers a global guard that reads the `access_token` cookie, checks the ES256 signature, issuer, audience and `at+jwt` type with the public key (only ES256 is accepted, so a token signed with the public key as an HMAC secret is refused), and sets an `AuthenticatedPrincipal` (`userId`, `platformRole`, `memberships`). A route needs the access token unless it is marked `@Public()`, which `nest-auth` re-exports from `@nestjs/authentication`. Also `setAuthCookies`, `clearAuthCookies` and `readRefreshToken` for the cookies the gateway sets, and `publicKeyId` for the `kid` of a key. `@nestjs/authentication` is a new peer dependency.
