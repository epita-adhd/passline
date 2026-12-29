# ADR-0004: Identity signs the access token, the gateway verifies it, and it lives in an HttpOnly cookie

- **Status:** Accepted
- **Date:** 2026-12-26
- **Deciders:** Ali ElRogbany

## Context

[ADR 0003](./0003-resolve-tenant-and-status-at-the-gateway.md) has the gateway check a JWT that carries the user's memberships. It does not say who signs that token, how the gateway trusts it, or how a browser holds it.

- **Only identity should be able to create a token.** If every service shared a signing secret, any one of them (or a leak from one) could make an admin.
- **The gateway runs as two replicas** and must verify a token without calling identity on each request.
- **The client is a PWA.** A token in JavaScript storage can be read by any script on the page. A cookie marked `HttpOnly` cannot.
- **Nest ships `@nestjs/authentication`** (v1.1.0, listed in `backend/AGENTS.md`). It signs and verifies JWTs, and issues single-use refresh tokens. It has no JWT-in-cookie support, and no persistent refresh token store.

## Decision

1. **Asymmetric signing, ES256 (P-256).** Identity holds the private key and is the only service that can read it (a Compose secret, mounted in no other service). The gateway holds the public key (a Compose config). `scripts/generate-jwt-keys.sh` makes the pair into `secrets/`, which git ignores. The gateway accepts only `ES256`, with the issuer `passline-identity`, the audience `passline` and the type `at+jwt`.
2. **The public key is a mounted PEM file**, read at start. There is no JWKS endpoint and no call to identity at runtime. The token's `kid` is the thumbprint of the public key.
3. **The gateway owns the cookies.** Identity's `/auth/login`, `/auth/refresh` and `/auth/logout` are internal: they take and return tokens as JSON, and the gateway calls them through `ApiRequestService`. The gateway sets and clears the cookies, and answers the browser with `{ expiresIn, user }`, never a token. `/auth/register` is internal too but has no token to hand over: it creates the account and answers with the user, and the browser signs in afterwards.

   | Cookie          | Path        | Max-Age                   | Flags                                      |
   | --------------- | ----------- | ------------------------- | ------------------------------------------ |
   | `access_token`  | `/`         | `expiresIn` from identity | HttpOnly, SameSite=Strict, `Secure` by env |
   | `refresh_token` | `/api/auth` | `refreshExpiresIn`        | HttpOnly, SameSite=Strict, `Secure` by env |

   The refresh cookie is scoped to the auth path, so the browser does not send it with every request. `Secure` is on in the gateway unless `AUTH_COOKIE_SECURE=false`. The Compose file and `.env.example` set it to `false`, because nginx serves plain http on 127.0.0.1 there, so that is the local default. A deployment behind https must set `AUTH_COOKIE_SECURE=true` (or remove the line from its environment, which makes the gateway use its own default).

4. **CSRF.** A cookie goes with every request from any site, so the gateway calls `app.enableCsrfProtection()`: a request that is not `GET`, `HEAD` or `OPTIONS` is refused with 403 unless `Sec-Fetch-Site` says same origin, or its `Origin` has the gateway's host. Requests with neither header (other services, `curl`) pass. Together with `SameSite=Strict` this is the whole defence: the library's own cross-site cookie check applies to its session provider, not to the provider we wrote.
5. **Short access token, single-use refresh token.** The access token lifetime is `JWT_ACCESS_TOKEN_TTL` (`15m` by default, a number and `s`, `m`, `h` or `d`). The refresh token lasts 30 days, up to 90 days for a chain of refreshes. It is opaque, stored hashed, and spent on use. A token used twice revokes its whole family. Refreshing reads the role and memberships again, so a removed membership is gone from the next access token, and a suspended user cannot refresh.
6. **Refresh tokens are stored in identity's database** by a TypeORM store (`refresh_tokens` and `revoked_refresh_families`), because the library ships only in-memory stores and refuses them in production.

## Options considered

|                  | Asymmetric, mounted key (chosen) | Shared HMAC secret     | Asymmetric, JWKS endpoint        |
| ---------------- | -------------------------------- | ---------------------- | -------------------------------- |
| Who can sign     | Identity only                    | Every holder of secret | Identity only                    |
| Gateway needs    | A file                           | A secret               | Identity up, and a cache         |
| Rotating the key | Redeploy with a new file         | Redeploy everywhere    | Publish both keys, no redeploy   |
| Moving parts     | None                             | None                   | Endpoint, cache, refetch on miss |

We rejected the shared secret because it defeats the point: the gateway could then sign. We rejected JWKS for now: with one issuer and two replicas, a file is simpler, and a rotation is a redeploy, which signs everyone out once. We chose ES256 over RS256 for the shorter signatures (every request carries one in a cookie) and the faster signing.

A header (`Authorization: Bearer`) would have worked with the library as it is, but the browser would have to keep the token in JavaScript. We took the cookie and wrote a small provider for it.

## Consequences

### What becomes easier

- A stolen service cannot make tokens. Reading a token from the page is not possible.
- The gateway has no calls to identity on the request path, and no state: both replicas verify the same cookie.
- Services never see a JWT or a cookie. `ApiRequestService` forwards only the correlation ID.

### What becomes harder

- **A token can be larger than the cookie budget.** A base64 token must fit nginx's 8k header line, which also carries the refresh cookie when it is sent. With memberships as a map (`tenantId` to role) about 107 fit, against 77 as an array. [ADR 0003](./0003-resolve-tenant-and-status-at-the-gateway.md) set a limit of about 100, which holds.
- **Refreshes must not race.** Every tab shares the cookie, and a spent refresh token revokes the family. Two tabs refreshing together sign the user out. The frontend (`api-client`, not built yet) has to serialize refreshes across tabs, for example with Web Locks. A short grace window in identity is the fallback.
- **A leaked access token works until it expires.** There is no revocation list. The lifetime is the bound.
- **The private key file is readable by the machine's other users.** `generate-jwt-keys.sh` writes it with mode 644 inside a 700 `secrets/` folder, because Compose bind-mounts the file and ignores a secret's own mode, so the container user must be able to read it. Only identity mounts it in a container. On a shared host or in production, use a real secret store (Docker Swarm or Kubernetes secrets, or a vault) instead of this file.
- **Rotating the key signs everyone out**, until a second public key is accepted at the gateway.
- **`@nestjs/authentication` is ESM-only.** It loads through `require()` of an ES module, which needs a Node version that allows it (the image uses Node 24) and an external in the bundle, as every `node_modules` package already is.
- **A `Secure` cookie only works over https, with one exception.** The local compose setup sets `AUTH_COOKIE_SECURE=false`, so its cookies are not `Secure` and every browser accepts them over plain http. If you turn it on without https, the browser silently drops the cookies: login answers 200 but every later request is a 401. Chrome and Firefox still accept a `Secure` cookie from `localhost`, and Safari does not, so with `AUTH_COOKIE_SECURE=true` locally use Chrome or Firefox, or serve https.

## Action items

- [x] `contracts`: the claims, cookie names and sign-in schemas.
- [x] `nest-auth`: the cookie provider, the guard and the cookie helpers.
- [x] Identity: sign-in, refresh, logout and the refresh token store.
- [x] Gateway: verify the cookie, the sign-in routes, CSRF.
- [ ] `api-client`: send requests with credentials, and serialize refreshes across tabs.
- [ ] Gateway: resolve the tenant from the header and the memberships, and set the identity headers ([ADR 0003](./0003-resolve-tenant-and-status-at-the-gateway.md)).
- [x] Identity and gateway: sign-up (`POST /auth/register`, public at the gateway). The password is hashed with bcrypt at cost 12, the same hasher as sign-in, and the user and the `user.registered` event are saved in one transaction.
- [ ] Identity: an admin creating an organizer, with the tenant ([ADR 0003](./0003-resolve-tenant-and-status-at-the-gateway.md)).
