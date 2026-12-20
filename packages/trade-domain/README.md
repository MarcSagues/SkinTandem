# Trade domain

Framework-independent TypeScript agreement transitions. This module has no network calls, database, clock or user session. All changes return a new value (including copied asset lists), allowing a service to use an optimistic-lock compare-and-swap before committing.

## Perspective, revision and version

`offeredAssetIds` always refers to the original initiator's assets. `requestedAssetIds` always refers to the original recipient's assets. The counteroffer proposer can be either player. A sent revision is implicitly approved by its proposer; only the other participant may accept it. `acceptedRevision` is set only when both approve the current revision. Editing/reopening both increments the revision and clears the previous approval. `version` increments on every committed transition, not just proposal changes.

The caller must validate item ownership/tradability against fresh inventory snapshots and persist immutable revisions and asset reservations transactionally. No domain transition reserves an item on Steam. A compare-and-swap on `version` and unique active asset reservations are required to prevent concurrent acceptance of competing trades. The repository must atomically release the old revision reservation if reopening an agreement.

## External Steam boundary

The initial designated sender is the original initiator. `linkSteamOffer` only links an ID the sender reports: `PENDING_ON_STEAM` with `steamVerification: REPORTED`. A reported ID alone is not evidence that an offer exists, has been accepted or rejected. The public API must never let a user submit `AUTHORIZED_SOURCE` observations directly. Call `applySteamObservation` only from a vetted backend adapter / internal worker, and separately audit every observation. The helper is included for future integration and unit tests, not a declaration of live integration capabilities.

To transition from pending to a Steam outcome, the observation must be authorized, temporally newer, use the same reported offer, both parties, and the complete original per-side asset sets. Correct ID/participants with mismatched items blocks the agreement as `MISMATCH` and does not assign that offer's outcome to the agreement. Finality requires an exact, authorized observation at or after the 7-day protection deadline; elapsed time alone is insufficient. A reversal never attributes the initiator without separate evidence and is not a reputational accusation. Exact item correlation after transfers must use the original snapshots, rather than assuming Steam asset IDs do not change.

Rejected and canceled offers are distinct (`DECLINED` vs `WITHDRAWN`) and the `steamOutcome` distinguishes external results from web actions. Web expiration and closing an unverified trade require the application's deadline/consent policies. No automatic late-event reconciliation from terminal states is implemented. An internal/manual review must deal with contradictions, mismatches and late evidence before reopening or changing previously verified outcomes.

## Verification

```sh
node --experimental-strip-types --test packages/trade-domain/test/domain.test.ts
```
