---
'@epita-adhd/contracts': minor
---

Add the sign-up contract. `registerRequestSchema` (email, name and a password of 8 to 72 bytes, as bcrypt ignores the rest) and `registeredUserSchema` are the body and the answer of `POST /auth/register`. `userRegisteredPayloadSchema` is the payload of the `user.registered` event (`userId`, `email`, `name`, never a password or hash). New error code `email_already_registered`.
