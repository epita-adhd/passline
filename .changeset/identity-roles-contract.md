---
'@epita-adhd/contracts': minor
---

Add `platformRoleSchema` (`attendee`, `admin`), `tenantRoleSchema` (`organizer`, `door_staff`) and `userStatusSchema` (`active`, `suspended`), with their types. `tenantStatusSchema` and the new schemas now live in `src/identity/schemas/`: one folder per service in `contracts`. The exports of the package do not change.
