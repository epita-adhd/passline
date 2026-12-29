---
'@epita-adhd/nest-observability': minor
---

Mark the health routes `@Public()`, so a service that checks access tokens (the gateway) answers its probes without one. `@nestjs/authentication` is a new peer dependency.
