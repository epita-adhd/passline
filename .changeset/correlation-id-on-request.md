---
'@epita-adhd/nest-observability': patch
---

`CorrelationIdMiddleware` now also sets the correlation ID it settled on in the headers of the request. Before, a request that arrived with no `X-Correlation-Id`, or an invalid one, kept none or the invalid one in `request.headers`, while the response, the logs and the context had a generated ID, and the error filter could read the header back and answer with yet another one.
