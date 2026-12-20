# Architecture — MVP

```text
Next.js / React web             future native SwiftUI client
         |                                    |
         +-------- versioned REST API --------+
                        NestJS
                  validation (Zod)
        +-------------+-----------+-------------+
        | marketplace | requests  | negotiation |
        | inventory   | matching  | revisions   |
        +-------------+-----------+-------------+
                           |
                      PostgreSQL
         immutable snapshots / events / notifications
                     unique reservations
                           |
              internal reconciliation boundary
                           |
                 Steam adapter (DISABLED)
```

## Decisions

- TypeScript monorepo. NestJS modular-monolith shape, not microservices. API-connected Next.js web app. Future iOS uses the very same versioned API.
- SQL migrations + parameterized pg queries, with embedded PostgreSQL (PGlite) for setup/tests. Keep local development reproducible; production uses a separate PostgreSQL process. No Prisma/Redis yet. Redis/worker infrastructure only when an approved external integration actually requires jobs.
- Prices: whole euro cents, estimate provenance/timestamp, not a balance or money transfer. External 64-bit IDs represented as strings.
- Public endpoint bodies are validated and strict. Opaque server-side application sessions for local fictional accounts. Cookie stores the random token; PostgreSQL stores its hash. Eight-hour expiry, revocation/rotation, exact origin, credentialed CORS and session-bound CSRF checks. No browser identity header. Demo prohibited outside loopback; live Steam OpenID integration, HTTPS/Secure cookie policy, rate limits and authorization review gate public deployment.
- No payment, custody, lending, paid promotion or pro verification in this slice.

## Negotiation invariant: first accepted wins

Sending or countering does NOT reserve anything. A trader can negotiate the same skin with different people. Accept the current revision, version and correct actor; inside one transaction lock and recheck all assets; insert exclusive reservations; move the winner to AGREED; close competing SENT/COUNTERED proposals sharing any asset as SUPERSEDED, and write notifications for the participants. A competitor has no reputation penalty and needs a new offer to restart. A 409 rejects a simultaneous losing acceptance. Even during protection the agreement retains reservations.

Current release deliberately serializes trade lifecycle writes using a PostgreSQL table-level writer gate before row locks, keeping the cross-trade closure transaction deadlock-safe among those writes. Unique reservations independently enforce one asset/one agreement. The gate is suitable for the local MVP but limits throughput: replace it with a tested fine-grained strategy before scaling. Multi-connection Postgres contention testing required.

## Steam

Identity onboarding is a separate internal boundary from operation reconciliation. The future provider receives a strictly preflighted OpenID assertion and must actually verify its signature and discovery against an approved, constrained HTTPS transport. Registered callback/realm only; independent random state and browser binding hashed at rest; ten-minute expiry; atomic consumption and nonce uniqueness. No simulated evidence can enroll a verified account or issue a session. The session table isolates DEMO and STEAM modes; the running app accepts only DEMO. Routes report unavailable and no provider makes live requests. See ADR-004.

Manual handoff, offer ID optionally reported. No actual adapter credentials or live operations. The core distinguishes user-reported status, verified matching, verified decline/cancel/expiry, mismatch, verified completion/protection, finality and reversal. The internal reconcile method accepts only server-established authorized evidence; there is no public endpoint or live producer. Tests inject synthetic trusted fixtures for deterministic validation, never real users or trades. Distinguish cancellation from reversal; no blame or reputational warning from unverified or unattributed events. Inventory snapshots touched by a confirmed external outcome are hidden/disabled until refreshed, rather than assuming old ownership.

Unverified reported offers need a deliberate expiry/closure + inventory refresh policy before beta. Reopening an agreed trade requires a new revision and acceptance. No automatic reactivation of superseded offers.
