# Password access for the website

## Decision and plan

Use server-only **Secret environment variables on Vercel**. Local development
loads the same two variable names from `.env.local`. The browser sends an entered
password over HTTPS to the server and receives an HttpOnly session cookie; it
never receives the configured password or signing secret.

1. Set `LOGIN_KEY` to the exact viewer password. Use a separate random signing secret of at least 32 bytes.
2. Keep `LOGIN_KEY` and `SITE_SESSION_SECRET` in `.env.local` locally,
   and in the existing Vercel project's Production/Preview environment settings.
3. Protect HTML, API, bundled media, backup JSON, and image optimizer requests
   with the root `middleware.js`. Each data/admin API also checks the session.
4. Deploy to a preview, test unauthorized/authorized requests, then deploy to
   production and repeat those checks on the actual domain.

Vercel documents environment variables as the place for server credentials and
requires a new deployment after variable changes:
[environment variables](https://vercel.com/docs/environment-variables).
Routing middleware runs before static resources and supports session checks:
[middleware setup](https://vercel.com/docs/routing-middleware/getting-started).

## Files and credentials

- `.env.local`: server-only viewer password and random signing secret.
- `.site-access.local.txt`: the generated password, for the owner to read locally.
- Both files are excluded by `.gitignore` and `.vercelignore`. The build copies
  only the three HTML pages and `assets/` to `public/`; server modules stay out.
- `npm run access:setup` preserves existing credentials. To intentionally change
  the password, run `npm run access:setup -- --rotate`. Updating either the password
  or the signing secret revokes existing sessions after redeployment.
- Everyone signed in can edit the story, upload media, play the journey and reset the cake. There are no additional passwords.

Do not save the password or session token in localStorage, sessionStorage,
browser JS, checked-in files, `vercel.json`, or variables with public prefixes.
An encrypted/local file served by the frontend would still be downloadable and
is not used as a credential store.

## Runtime behavior

Anonymous HTML requests redirect to `/login`, with a validated same-origin
return path. Resource/API requests return 401 without private data. The public
allowlist is limited to the login document, its JS/CSS/password overlay, and the
session endpoint. Missing server configuration returns 503 for protected paths.

The session is a signed JWT verified with the established `jose` library,
restricted to its issuer/audience/algorithm and current credential version.
It expires after eight hours. The production cookie has `__Host-` prefix,
`Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, and no persistent Max-Age.
The browser may restore session cookies when restoring tabs, so expiry is also
enforced by the server. **Khóa trang** clears the cookie; the API checks every
protected request. Session checks on tab return also handle expiry/logout.

Only the last typed password character appears for one second; pasting and
autofill remain masked. Login/logout require a matching Origin and reject
cross-site requests. Login attempts are limited to ten per ten minutes per IP.
When existing Upstash/KV REST credentials are configured, an atomic Redis
counter shares the limit across all instances. Without Redis the limit is
per process; the generated password has 128 bits of randomness and should be
kept rather than replaced with a short PIN.

Blob upload token issuance requires a valid site session.
Vercel's signed upload callbacks remain available without a browser cookie and
are authenticated by the Blob SDK.

## Local use and verification

Run `npm run access:setup`, then `npm run dev`. The preview binds to 127.0.0.1;
set `PORT` to choose another port. It runs the same middleware and real login
handler as production. Its admin demo edits still remain in memory.

## Historical deployment checks before the single-password change

Checks: all 38 tests in `npm test` and `npm run build` pass. Local browser checks
are in the ignored `.preview/site-access-qa.mjs`; only local story metadata is
stubbed for rendering. `.preview/live-site-access-qa.mjs` checks both the real
preview and production domain in Chrome and WebKit, without data stubs: login,
one-second masking, anonymous resource blocking, Secure/HttpOnly cookies, R2
downloads, both bundled MP4 byte ranges, opening the anniversary, and logout.
The exact 18-milestone story checksum matches the pre-deployment snapshot.
The existing production journey password also still opens its 18 milestones.
Public build output was scanned for the actual credential values; none were
found. The live test report is `.preview/live-site-access-result.json`.

## Production status and remaining boundary

Deployed and verified at https://savethedates.vercel.app/login, in the existing
`save_the-dates` Vercel project. Before deployment, the workspace was updated
from `origin/main` at `ba76508` so the newer R2 storage, journey film and
Christmas theme were retained. The password work was then reapplied to that
code and conflicts resolved. A safety stash retains the pre-sync changes.

Before the migration to `LOGIN_KEY`, `SITE_PASSWORD_HASH` and `SITE_SESSION_SECRET` existed as `sensitive` (Secret)
variables for both Production and Preview. The preview uses a separate hash
salt/signing key and an isolated admin password; existing Production admin,
journey and storage credentials were not changed. Variable values were never
printed or embedded in the frontend. `.env.local` remains the owner's local
copy, and `.site-access.local.txt` contains the generated viewer password.

Verified preview: `dpl_BShaCEZ9VRApg6WazvssS8nftAoE`.
Verified production: `dpl_5Q3jgMSt4UF5vLCk7SEmhDvraCeR`, build
`4f25ab702bcffdb0`. Production browser checks ran against the public domain,
including the unchanged data checksum and R2 access after login.

The implementation is committed locally on `codex/site-password`. A push to
GitHub was attempted but no authenticated GitHub session is available; the
remote `main` branch was not changed. The live site was deployed directly with
the authenticated Vercel CLI. Publish the local commit to `main` before the next
Git-based update, so an older source tree does not replace the gate.

This gate protects requests through this website. Existing public Blob URLs,
previously downloaded copies, historical deployments, and any public GitHub
repository do not become private through a cookie on the website domain.
Migrating existing media to private Blob storage and restricting repository/
historical deployment access is a separate change; no data was moved or deleted.

The dependency audit also reports pre-existing advisories in the old
`@vercel/blob` dependency tree (`undici`/`@fastify/busboy`). The new login uses
bounded JSON rather than multipart. An automatic major Blob SDK upgrade was
not applied as part of the access gate; it needs upload compatibility testing.
