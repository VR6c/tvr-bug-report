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
| B-tree indexes on `BugReport` filter columns (`featureId`, `workflowStatus`, `assigneeId`, ...) | filtered list 0.36ms, My Queue 0.10ms DB time at 50k rows; not changed | not tried | Planner already walks the PK backwards and stops after 20 matches. Nothing to win. Revisit only for a filter that matches very rarely (it would scan the whole table). |
| `pg_trgm` GIN indexes on the 5 searched columns | search for a rare term, 50k rows: 54.9ms → 0.08ms DB time (baseline 54.8 / 54.9, two runs); inserts +0.03ms/row | not shipped | Real win, but production has 6 bugs, so today it is a 6-row scan. Needs the extension plus raw index DDL that `prisma db push` doesn't manage. Revisit at roughly 10k+ bugs: the scan is linear, so ~11ms per 10k rows. |
| Stats `groupBy` over the whole table | 13.6ms DB time at 50k rows | not tried | Already one query; cost is linear but small next to the round trip. |

Method for the two rows above: Neon branch `perf-baseline` (copy-on-write from
production, 50k synthetic bugs, `VACUUM ANALYZE`), `EXPLAIN (ANALYZE)` DB-side
times only; add the ~260ms round trip for request latency.

Not changed: JS bundle (331 KB gzip across all chunks, no heavy client-only
libraries found), notifications polling (15s, already paused in background tabs).

Guarding: no automated latency check yet. A cheap one is a CI step that starts
the server and fails if `/api/bugs?pageSize=20` median exceeds a budget (for
example 2× a recorded baseline), run against a local database.
