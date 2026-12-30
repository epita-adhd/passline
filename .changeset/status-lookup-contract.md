---
'@epita-adhd/contracts': minor
---

Add the error codes `user_not_found` and `tenant_not_found`, which identity's `GET /statuses` answers with a 404 for an ID it does not know.

Add `statusLookupQuerySchema` and `statusLookupResultSchema` (and their types): the query and the answer of identity's `GET /statuses`, which tells the gateway whether a user is `active` or `suspended` and, when the request names a tenant, that tenant's status.
