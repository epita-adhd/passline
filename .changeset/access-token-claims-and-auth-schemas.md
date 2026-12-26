---
'@epita-adhd/contracts': minor
---

Add what the access token and the sign-in routes share (ADR 0004). `accessTokenClaimsSchema` (`sub`, platform `role`, and `memberships` as a map from tenant to tenant role, also exported as `membershipsSchema`), with `ACCESS_TOKEN_ISSUER`, `ACCESS_TOKEN_AUDIENCE`, `ACCESS_TOKEN_TYPE` (`at+jwt`) and the cookie names `ACCESS_TOKEN_COOKIE` and `REFRESH_TOKEN_COOKIE`. The request and response schemas of sign-in: `loginRequestSchema` (the email is trimmed and lowercased), `refreshRequestSchema`, `issuedTokensSchema` (identity to gateway), `authUserSchema`, `authResultSchema` and `authSummarySchema` (what a browser gets, with no token).
