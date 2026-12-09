# MailTrial

Multi-user webmail that sends real email through Mailtrap Email API/SMTP and receives
real email through Mailtrap Inbound Email, living within Mailtrap's free tier. This is the
fixed reference app for comparing AI SDLC frameworks.

## Tech stack

TypeScript (strict) · Next.js App Router · SQLite (better-sqlite3) · bcrypt · sanitize-html ·
Vitest (unit/integration) · Playwright (E2E) · Docker + docker compose.

## Quick start (mock mode — no external services)

```bash
cp .env.example .env
docker compose up
```

The app is at `http://localhost:3000`. `MAIL_TRANSPORT=mock` is the default, so dev, tests and
CI never touch Mailtrap and consume zero quota.

> **Warning** — `MAIL_TRANSPORT=mailtrap` uses **real Mailtrap quota**. Use it only for the
> real-integration acceptance items (11–18).

## Environment variables

| Variable | Purpose | Example | Set by |
| --- | --- | --- | --- |
| `MAIL_TRANSPORT` | `mailtrap` or `mock` | `mock` | Tester |
| `TRIAL_SLUG` | DNS label for this trial | `bmad` | Tester |
| `BASE_DOMAIN` | Cloudflare zone supplied for trials | `example.com` | Tester |
| `CLOUDFLARE_API_TOKEN` | Scoped Cloudflare token (§7) | — | Tester |
| `CLOUDFLARE_ACCOUNT_ID` | Account owning the zone and tunnel | — | Tester |
| `MAILTRAP_API_TOKEN` | Mailtrap API auth | — | Tester |
| `MAILTRAP_ACCOUNT_ID` | Mailtrap account id (may be looked up) | — | Tester/provision |
| `MAIL_FROM_DOMAIN` | Verified sending domain = `<slug>.<base>` | `bmad.example.com` | provision |
| `PUBLIC_BASE_URL` | Tunnel URL | `https://app-bmad.example.com` | provision |
| `TUNNEL_TOKEN` | Token `cloudflared` runs with | — | provision |
| `MAILTRAP_INBOUND_FOLDER` | Inbound folder name | `mailtrial-bmad` | provision |
| `MAILTRAP_WEBHOOK_SECRET` | Webhook signing secret | — | provision |
| `INBOUND_POLL_SECONDS` | Poll interval; 0 = off | `60` | Tester |
| `DEFAULT_DAILY_SEND_CAP` | Per-user default cap | `25` | Tester |
| `ACCOUNT_DAILY_SEND_LIMIT` / `ACCOUNT_MONTHLY_LIMIT` | Mailtrap figures for display | `150` / `4000` | Tester |

## Mailtrap domain verification (one-time setup)

1. Create a Mailtrap account and an **Admin-access API token**.
2. Fill `.env` with `MAILTRAP_API_TOKEN`, `MAILTRAP_ACCOUNT_ID`, `BASE_DOMAIN`, `TRIAL_SLUG`.
3. Run the provisioner (below); it creates the sending domain, DNS records, tunnel, inbound
   folder and webhook entirely by API — **no dashboard clicks**.

## Cloudflare provisioning, status and teardown (§7)

The provisioner creates and tears down an entire per-trial stack by API:

- Sending domain `slug.base` in Mailtrap, plus its verification/SPF/DKIM(×2)/DMARC DNS records
  in Cloudflare (DNS-only, `proxied:false`), copied exactly from Mailtrap's `dns_records`.
- A remotely-managed Cloudflare Tunnel `mailtrial-<slug>` with ingress
  `app-<slug>.<base> → http://app:3000`, and a proxied CNAME `app-<slug>.<base>`.
- Inbound folder `mailtrial-<slug>` and the `inbound_receiving` webhook.

```bash
npm run provision          # idempotent; safe to re-run
npm run provision:status   # per-resource existence + verification state
npm run teardown -- --dry-run   # lists only this trial's resources
npm run teardown                # removes them, leaves unrelated records untouched
```

**Cloudflare token (least privilege):**
- Zone → Zone → **Read**
- Zone → DNS → **Edit** (scoped to the one zone)
- Account → Cloudflare Tunnel → **Edit**

Using the Global API Key fails the least-privilege criterion.

Every DNS record the trial creates carries the comment `mailtrial:<slug>`, so ownership is
provable at teardown. The manifest `provision/<slug>.json` records created resource ids only
(no secrets).

## Tests

```bash
npm test           # Vitest: unit + integration (sanitizer, threading, quota, webhook sig, provision)
npm run test:e2e   # Playwright E2E (mock mode)
npm run typecheck
npm run lint
```

Tests always run against the **mock transport** and mocked Cloudflare/Mailtrap clients; they
never hit the real Mailtrap API.
