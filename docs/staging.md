# Local Steam staging (Windows / Docker Desktop)

This is a private rehearsal, not a public deployment. It does not import your existing
installation's database and never creates, accepts, cancels or reverses a Steam offer.
Steam login and manual public inventory sync are available; automatic offer status and
reversal attribution remain unavailable. Optional price and item-detail providers are off by default.

## 1. Start (Windows 10/11)

1. Extract the checkpoint into a **new folder**, for example
   `%USERPROFILE%\Documents\SkinTandem_Staging`. Do not overwrite your working checkout.
2. Start Docker Desktop with the **Linux containers** engine and a current Compose V2.
3. From that folder run in PowerShell or Command Prompt:

   ```powershell
   .\start-staging.cmd
   ```

   The launcher uses a process-only PowerShell execution-policy setting, not a machine-wide
   change. Review `scripts/start-staging.ps1` before executing downloaded code.
   It verifies the local Docker context, generates unique staging secrets once, builds the
   images, starts PostgreSQL/API/web/Caddy, exports the public local CA and runs the HTTPS
   smoke check. It never follows the OpenID redirect. Node or PostgreSQL installation on
   Windows is not required.

   Project: `skintandem-staging`. Endpoint: **https://skintandem-staging.lvh.me**.
   Only IPv4 loopback port 443 is published; the database, backend and frontend have no
   direct host ports. The domain must resolve locally to 127.0.0.1. The script refuses
   non-loopback DNS. If the DNS resolver blocks this name, add
   `127.0.0.1 skintandem-staging.lvh.me` to the Windows hosts file manually after reviewing
   the change (administrator permissions required), then restart the browser. Do not
   bypass TLS or use a public tunnel.

   **Port 443:** the OpenID adapter intentionally forbids alternative HTTPS ports.
   If your original SkinTandem or another service already uses 443, inspect
   `docker ps --format "table {{.Names}}\t{{.Ports}}"` and stop ONLY the project you intend
   to pause using its original compose configuration. The staging launcher will not stop
   other projects. Never use `down -v` or prune volumes to resolve this.

   Keep `infra/deploy/.env.staging` private, backed up alongside your staging database.
   Do not regenerate the encryption key when restarting or updating this staging project.
   The same staging project name reuses its own volumes; do not create a second
   independent checkout with a different secret file under that project name.

## Updating a Git checkout

The private Git repository is the source of truth. If you have an earlier ZIP-based
installation, clone the repository into a different folder and copy **only** the
existing `infra/deploy/.env.staging` file from the ZIP-based installation to the same
relative path in the clone. This is a local copy; never commit or upload it. Keep the
old folder until the clone is confirmed working. The Compose project name remains
`skintandem-staging`, so PostgreSQL and Caddy's existing named volumes are reused.

From the clone, run `start-staging.cmd` initially. Subsequent updates:

```powershell
.\update-staging.cmd
```

This checks the Git branch, expected origin and clean worktree, pulls only a fast-forward
update from main and then invokes the local staging launcher. It preserves all named
volumes and the private local configuration. It does not force changes, delete local
data or automatically deploy to any public environment. Running the local update
requires Git for Windows, your authenticated access to the private repository, and Docker
Desktop already running. Optionally add `-RunPgTests`.

## CSFloat and item previews (0.19)

From the existing Windows clone, with Docker Desktop running, use these commands.

```powershell
git pull --ff-only origin main
.\start-staging.cmd -WithCSFloat
```

Open **Inventory → Sync with Steam** once to refresh existing items. The worker prices up to ten distinct variants per cycle, starting with uncached items. Allow several minutes for a large inventory. The app reloads prices automatically. The local selection is saved in the ignored `infra/deploy/.staging/csfloat.enabled` marker. Later runs of `update-staging.cmd` remember it. `-WithPrices` explicitly switches back to Skinport and `-WithoutPrices` stops refreshes. With CSFloat, the same worker also refreshes the Skinport catalog as the fallback for items CSFloat cannot price (ADR-012). Run only one pricing worker per database. Existing quotes expire normally when refreshes stop.

- The [CSFloat listings API](https://docs.csfloat.com/) receives the English market hash name and, for Doppler variants, the verified finish index. No Steam account, trade link, certificate or asset IDs are sent to the pricing service. No purchases, listings or sales are submitted.
- Estimates use the middle price of the three cheapest distinct active buy-now items returned for the exact wear, edition and phase. A current [ECB euro reference rate](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html) converts USD cents to EUR cents. These are asking prices. There is no separate premium for a rare pattern, float, stickers or charms. Fewer than three valid comparables leave the price unknown.
- The refresh lease is shared across workers. Quotes expire after 15 minutes. A throttled or unavailable provider cannot silently substitute a Skinport median. Inspect Inventory status or run `docker logs --tail 10 skintandem-staging-pricing-1`. A 401/403 delays retries for 30 minutes. Review API access and redistribution rights before making the site public.
- If Inventory reports CSFloat denied the anonymous request, run `.\start-staging.cmd -ConfigureCSFloat` in Windows PowerShell. Enter the **operator's CSFloat API key** only at the hidden prompt. Windows encrypts it with DPAPI in the ignored `infra/deploy/.staging/csfloat.dpapi`. This takes precedence over the existing environment setting when using the launcher. Docker administrators can still inspect the worker environment. Never share Docker inspect output. To rotate the saved key repeat the command. To remove it stop pricing, remove only that file and recreate the pricing container when next needed. No Steam credentials are involved.
- If the denial is from the ECB, check the worker's HTTPS access to `www.ecb.europa.eu`. A CSFloat key cannot fix it. After an anonymous denial, a newly configured worker can retry with a key. HTTP 429 cooldowns still apply.
- The listings request supports an optional operator-only `STAGING_CSFLOAT_API_KEY` in the existing ignored `infra/deploy/.env.staging`. If access is denied, check the operator's permissions and restart with the same command after updating the setting. Keep all existing database and trade-link secrets intact. Never ask a player for a key or paste keys in chat.
- Phase detection requires a known paint index for that weapon. The importer can use an explicit per-asset index where available. If absent, the optional [CS2.SPACE inventory provider](https://cs2.space/docs/cs2-inventory) requires `STAGING_INSPECTION_SOURCE=cs2-space` and `STAGING_CS2_SPACE_API_KEY` in the same file. Only **Sync with Steam + phase lookup** shares the public SteamID. A pattern seed cannot determine a phase.
- The magnifier opens a zoomable catalog image. Sticker and charm thumbnails are a separate inventory strip. Missing artwork uses initials. When a supported inspect certificate is available, **Inspect in CS2** launches the local game and **3D** opens [Inspekt](https://inspekt.gg/tools/cs2-inspect-link-viewer) in a new tab. This viewer requires WebGPU.
- Optional **Front side** and **Back side** stills require [Inspekt Render API](https://inspekt.gg/docs/render-api) access on a plan or trial. Use only a publishable `cs2pk_` key restricted to `https://skintandem-staging.lvh.me` as `STAGING_INSPEKT_PUBLIC_KEY` and rebuild via the startup command. It goes into browser code. Never use a secret key here. Each side is requested only on demand and can consume quota. Selecting a side or 3D shares the item's inspect link with Inspekt. No subscription is created by SkinTandem.

## Legacy Skinport mode

Run **Inventory → Sync with Steam** once after upgrading. The importer keeps
the English sticker names Steam includes on a weapon. Expand the applied
sticker count to read them or search by name. Missing labels, sticker position
and scrape wear remain unknown. There is no additional Steam request for stickers.

To opt in to a local Skinport catalog test after reviewing [ADR-008](adr/008-skinport-pricing.md),
use the following in **Command Prompt** from the clean Git clone on main. Pull first
because an older copy of the updater does not recognize the new switches.

```cmd
git pull --ff-only origin main && .\start-staging.cmd -WithPrices
```

This starts a separate worker for the public EUR catalog without sending the
user's SteamID or items. It remembers the preference locally in the ignored
`infra/deploy/.staging/skinport.enabled` file. Subsequent `update-staging.cmd`
runs retain it. To stop refreshes, run `.\start-staging.cmd -WithoutPrices`.
Cached estimates expire within 24 hours of their source timestamp.

Inventory shows the latest catalog status. Allow time for the initial download.
For a failed update inspect `docker logs --tail 10 skintandem-staging-pricing-1`.
An OK catalog can still lack a particular skin or phase. Median asking prices
exclude extra value from stickers, float and patterns. A partial inventory
estimate sums only the priced items. Missing quotes do not block negotiations.
No license for public redistribution is assumed by this local test.

## 2. Browser HTTPS trust (explicitly opt in)

Caddy uses a private, local certificate authority. The smoke check verifies TLS using
its exported public root without adding it to Windows' system trust store. The browser
will not trust it until you decide to trust that root. Trusting a CA grants it broad
certificate-signing trust for your account. Prefer a dedicated Windows test user/browser
environment and remove the root at the end. Do not install an unrelated CA or click
through a certificate warning.

After startup succeeds, from the staged repository directory run:

```powershell
# Convert the locally exported PEM certificate to Windows' DER format.
certutil -f -decode .\infra\deploy\.staging\root.crt .\infra\deploy\.staging\root.cer
if ($LASTEXITCODE -ne 0) { throw 'Certificate conversion failed' }
$certificate = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2 -ArgumentList (Resolve-Path .\infra\deploy\.staging\root.cer).Path
$certificate | Format-List Subject,Issuer,Thumbprint,NotAfter
```

The public certificate is exported directly from the local staging Caddy container.
Only after inspecting it and if you want to proceed, trust this specific CA for the
current Windows user (no administrator access needed in an unmanaged environment):

```powershell
Import-Certificate -FilePath .\infra\deploy\.staging\root.cer -CertStoreLocation Cert:\CurrentUser\Root
```

Restart the browser. Open **https://skintandem-staging.lvh.me** and inspect the
certificate and address bar before signing in. If the connection is not trusted,
stop and investigate; do not enter credentials on an untrusted site. Steam credentials
are entered only at the genuine `https://steamcommunity.com` sign-in destination.
A successful synthetic redirect check does **not** establish Steam's acceptance of
this particular realm or a real login.

When the rehearsal ends, remove *only the root imported for this test* by the recorded
thumbprint, not by subject name or a wildcard:

```powershell
# In the same PowerShell session, with the certificate object read above:
Remove-Item -LiteralPath ("Cert:\CurrentUser\Root\" + $certificate.Thumbprint)
```

If using a new shell, first recover the original exported root and confirm its
thumbprint against the one you imported. The root is not automatically removed by
stopping containers.

## 3. Real PostgreSQL regression suite

```powershell
.\start-staging.cmd -RunPgTests
```

This first runs the staging health/security smoke, then the domain/API test suite
against a separate PostgreSQL 16 instance on an internal-only QA network. Tests create
and drop disposable databases; the QA data is temporary and the service is stopped after
the run. No runtime staging data or actual Steam account is used. Steam tests use
fixtures/fake provider callbacks. All eight real-PostgreSQL-only scenarios should run
instead of being skipped. Inspect the actual output for PASS/FAIL; do not assume success.

The independent smoke harness itself can also be tested with
`node --test scripts/staging-smoke.test.mjs` (Node 22+, OpenSSL for its TLS fixture).

## 4. Controlled acceptance session (two consenting accounts)

Do not share Steam passwords, cookies, Guard codes, API keys, or the contents of
the staging secrets file. Use two isolated browser profiles. The automated test does
not sign in or make provider requests.

| Step | Check |
| --- | --- |
| A | Open staging, click **Sign in with Steam**, confirm the official Steam destination and sign in yourself. After return, the account should be authenticated. |
| B | Verify a second consenting account in a separate browser profile. Confirm switching profiles does not expose another account's data. |
| Inventory | In each profile add its own Steam trade URL and manually sync its public CS2 inventory. Confirm item identities, locked items, and applied sticker names and coverage of base estimates. Only the opt-in catalog updates independently. |
| List | List a small-value tradable item in staging only. Other account can find it and make an offer. Check Looking for / Any / Any knife / Any glove. |
| Negotiate | Send, counter, accept the same revision. Confirm only the other participant can accept a revision; agreed items are frozen. Review the first-accept-wins test in the separate automated suite. |
| Handoff | Inspect the frozen item checklist and destination Steam ID. Open the official handoff URL, confirm the destination. **Do not send an actual offer as part of this test.** Close the Steam tab. |
| Close | Both accounts attest that no Steam offer is open, close the agreement, and sync again. Status remains unverified, does not increase completed or reversal counters, and previous listings stay closed. |
| Errors | Verify private inventory/rate-limit/unavailable states as they occur naturally; do not repeatedly call Steam to force limits. Check retry timing and no fake status. |

Record only the step, pass/fail, and a redacted error message. Never send tokens,
trade URLs, cookies, callback query strings, screenshots with secrets or raw
configuration. If the real sign-in fails, stop and diagnose the failure instead of
working around the provider.

## 5. Stop or diagnose

```powershell
.\start-staging.cmd -Stop
```

This preserves staging DB and secrets. To inspect containers:

```powershell
docker compose -p skintandem-staging --env-file infra/deploy/.env.staging -f infra/deploy/compose.staging.yaml ps
docker compose -p skintandem-staging --env-file infra/deploy/.env.staging -f infra/deploy/compose.staging.yaml logs --tail 40 api web caddy
```

Do not share raw configuration/logs without checking for personal data. Keep
Docker Desktop current. Before public beta these local results still need independent
security/privacy, provider terms, and status-observation review. No external
deployment or public access is configured.
