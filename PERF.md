# Performance ledger

Measured against the production build (`next start`) with the Neon database
about 250ms away from the test machine, so **time ≈ 260ms × sequential DB round
trips**. Median of 8 requests after one warm-up, authenticated as admin.
Co-locating the app and database shrinks absolute numbers; the round-trip
counts are what these changes reduce.

| Idea | Baseline → Result | Verdict | Why |
|---|---|---|---|
| Cache the per-request user lookup (10s TTL, evicted on admin edits) | `/api/auth/me` 263ms → 4ms; every endpoint −~260ms | kept | The lookup was added for immediate deactivation and cost one round trip per call. Staleness: ≤10s per instance. |
| `/api/stats`: 9 counts → 1 `groupBy` | 562ms → 301ms | kept | Nine queries contended for the pool (two waves). Totals match `/api/bugs/by-feature`. |
| `/api/bugs`: `relationLoadStrategy: "join"` (Prisma `relationJoins` preview) | 1319ms → 315ms | kept | Default strategy issued a query per relation after the main query. |
| My Queue: fetch only the lists the role renders | 6 requests → 1–3 per mount | kept | Deterministic from the code; the other lists were never rendered. |
| Memoize / virtualize grid rows | not tried | n/a | No evidence of a render bottleneck; 20 rows per page. |

Not changed: JS bundle (331 KB gzip across all chunks, no heavy client-only
libraries found), notifications polling (15s, already paused in background tabs).

Guarding: no automated latency check yet. A cheap one is a CI step that starts
the server and fails if `/api/bugs?pageSize=20` median exceeds a budget (for
example 2× a recorded baseline), run against a local database.
