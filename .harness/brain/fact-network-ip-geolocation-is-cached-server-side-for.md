---
id: fact-network-ip-geolocation-is-cached-server-side-for
type: fact
status: active
confidence: high
scope: geotagging
created: 2026-12-04
updated: 2026-12-04
source: conversation/2026-12-04
tags: geotagging,caching,server
refs: src/lib/server/geoip.ts, src/lib/server/request-location.server.ts, src/lib/server/tracker/shared/origin.server.ts
---

# Network IP geolocation is cached server-side for 24 hours

Network IP geolocation resolves server-side and caches results for 24 hours per IP in geoip.ts; badge polling warms the cache, and entry origins read the IP from the request, never from the client.

## Evidence

- Observed in code and E2E: the badge resolved a device fix and a network estimate from the request.

## Links

src/lib/server/geoip.ts, src/lib/server/request-location.server.ts, src/lib/server/tracker/shared/origin.server.ts
