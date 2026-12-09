# Test Application Spec: MailTrial Web Email App

Nov 8, 2026 · @Robert Prince

**Contents**

1. [Purpose, scope and constraints](#mp6ps8wdfg7.59)
2. [Tech stack and architecture](#mp6ps8wdfg7.1603)
3. [Functional requirements](#mp6ps8wdfg7.3278)
4. [Mailtrap integration](#mp6ps8wdfg7.6491)
5. [Data model](#mp6ps8wdfg7.9328)
6. [Quota controls, quality bar and acceptance](#mp6ps8wdfg7.10743)
7. [Domain and tunnel provisioning (Cloudflare)](#mp6ps8wdfg7.19403)

## 1. Purpose, scope and constraints

MailTrial is a multi-user webmail app that sends real email through Mailtrap Email API/SMTP and receives real email through Mailtrap Inbound Email, all on Mailtrap's free tier. It is the fixed reference app for comparing AI SDLC frameworks and software factories: every trial builds this spec, on this stack, against this acceptance checklist.

**Mailtrap free-tier limits the app must live within** (as of 2026-11-08):

| Limit | Value | Design consequence |
| --- | --- | --- |
| Monthly volume | 4,000 emails, sent + received combined | Mock transport for dev/CI; per-user caps |
| Daily sending | 150 emails/day per account | Per-user daily send cap (default 25) |
| Sending domains | 1 verified domain per account | One shared Mailtrap account; trials run one at a time, each on its own subdomain (§7) |
| Users / log retention | 1 Mailtrap user, 3-day logs | App keeps its own copy of every message |
| Receiving domain | `@inbound-mailtrap.io` only (custom domains not yet available) | From = trial subdomain, Reply-To = inbound address |

**In scope:** sign-up/login, per-user mailbox, compose (rich text), send, receive, reply/reply-all/forward, threading, attachments, folders/labels, star, trash, search, contacts with autocomplete, live inbox updates, minimal admin.

**Out of scope:** Mailtrap Email Sandbox and Email Marketing; OAuth/SSO; IMAP/POP/SMTP access for external clients; calendar; spam filtering beyond what Mailtrap provides; scheduled send; production hosting (the app runs locally in Docker; a Cloudflare Tunnel on the trial's subdomain gives it a public URL for webhooks, §7).

**Sources:** [Mailtrap plans](https://docs.mailtrap.io/account-and-organization/billing/plans) · [Inbound Email overview](https://docs.mailtrap.io/inbound-email/overview) · [Inbound GA changelog](https://feedback.mailtrap.io/changelog/inbound-is-generally-available)

## 2. Tech stack and architecture

The stack is fixed so trials are comparable; frameworks may pick libraries within each row but must not swap the row itself.

| Layer | Required | Notes |
| --- | --- | --- |
| Language | TypeScript (strict) | Node.js 22 LTS |
| App framework | Next.js (App Router), React | Route handlers for API, webhook and SSE |
| Database | SQLite | ORM of choice (Prisma or Drizzle); migrations committed |
| Auth | Email + password | Argon2id or bcrypt hashing; HTTP-only session cookie |
| Rich text editor | Any (e.g. Tiptap, Lexical) | Output sanitized HTML + generated plain-text part |
| Mailtrap client | Official `mailtrap` Node SDK or REST | Wrapped behind a `MailTransport` interface |
| DNS + tunnel | Cloudflare API (REST or official `cloudflare` SDK) + `cloudflared` | Provision/teardown scripts in TypeScript (§7) |
| Attachments | Local disk volume | Path configurable; served only to the owning user |
| Tests | Vitest (unit/integration), Playwright (E2E) | Run against mock transport; Cloudflare/Mailtrap APIs mocked in provisioning tests |
| Packaging | Dockerfile + `docker compose up` | SQLite and attachments on named volumes; `cloudflared` service under a `tunnel` compose profile |
| Source control | Git, in the provided repository (remote `origin`, branch `main`) | Commit working increments with clear messages as you go; push `main` to `origin` before reporting the build complete |

**Components:**

1. **Web UI** — responsive React pages: auth, mailbox list, thread view, compose, contacts, settings, admin.
2. **API layer** — Next.js route handlers; all mailbox data scoped to the session user.
3. **`MailTransport` interface** — `send()`, `createInbox()`, `listMessages(since)`, `getMessage(id)`, `getAttachment()`. Two implementations: `MailtrapTransport` and `MockTransport`, chosen by `MAIL_TRANSPORT=mailtrap|mock`.
4. **Inbound ingestion** — `POST /api/webhooks/mailtrap` (HMAC-verified) plus a background poller; both call one idempotent `ingestMessage()`.
5. **Event bus + SSE** — in-process emitter; `GET /api/events` streams `message.new`, `message.updated` and `quota.updated` to that user's open tabs.
6. **Quota guard** — checked before every send; records each send and receive in a usage ledger.

## 3. Functional requirements

Requirement IDs (FR-x) are what the acceptance checklist and trial scorecards refer to.

**Accounts and auth**

- **FR-1** Sign up with display name, local-part (e.g. `alice`), and password (min 12 chars). Local-part is unique and becomes `alice@<MAIL_FROM_DOMAIN>`.
- **FR-2** On sign-up, the app creates a Mailtrap inbound inbox for the user and stores its address (e.g. `alice-1a2b3c4d@inbound-mailtrap.io`). If Mailtrap fails, sign-up rolls back with a clear error.
- **FR-3** Log in / log out; sessions expire after 7 days idle. Rate-limit login to 5 failures per 15 minutes per account.
- **FR-4** The first registered user is the admin. Public sign-up can be turned off by the admin.

**Reading mail**

- **FR-5** System folders: Inbox, Drafts, Sent, Starred (virtual), Trash. Plus user-created labels; a message can carry several labels.
- **FR-6** Message list: sender, subject, snippet, date, unread/star/attachment indicators; 50 per page, newest first.
- **FR-7** Thread view groups messages by `Message-ID` / `In-Reply-To` / `References` (Mailtrap thread id used when present). Latest message expanded, earlier collapsed.
- **FR-8** HTML bodies are sanitized and rendered in a sandboxed iframe; remote images blocked until the user clicks "Show images". Plain-text fallback always available.
- **FR-9** Mark read/unread, star/unstar, apply/remove labels, move to Trash, restore, and "Empty Trash" (permanent delete). Bulk actions on selected messages. Every action here, including creating labels, is available in the web UI.
- **FR-10** Search across subject, from/to, body text and attachment filenames within the user's own mail; filters for folder/label, has-attachment, unread, date range. (SQLite FTS5 recommended.)

**Sending mail**

- **FR-11** Compose with To/Cc/Bcc (address autocomplete), subject, rich-text body (bold, italic, underline, links, bulleted/numbered lists, quote), and attachments.
- **FR-12** Every outbound message sets `From: "Display Name" <alice@MAIL_FROM_DOMAIN>` and `Reply-To: <user's inbound address>`, and is sent as multipart HTML + plain text.
- **FR-13** Reply, Reply-all and Forward: quote the original, set `In-Reply-To`/`References`, prefix `Re:`/`Fwd:` once, and carry original attachments on Forward. Reply and Reply-all go to the original's Reply-To address when it has one, otherwise to its From address, so ingestion must store the sender's Reply-To header as received.
- **FR-14** Drafts auto-save every 10 s and appear in a Drafts folder.
- **FR-15** Sent messages are stored locally in Sent with Mailtrap's message id and a delivery status (queued / sent / failed). Failures show the error and offer Retry.
- **FR-16** Attachments: up to 10 files, 2 MB total per message (stays under Mailtrap's free-plan message size); blocked executable types (.exe, .bat, .cmd, .js, .msi, .scr).

**Contacts**

- **FR-17** Contacts page: add/edit/delete name + email. Addresses the user sends to or receives from are auto-added as "recent" contacts.
- **FR-18** Autocomplete in To/Cc/Bcc matches name or email prefix, saved contacts first.

**Live updates**

- **FR-19** New inbound mail appears in an open Inbox within 5 s of the app ingesting it, via SSE, with an unread count in the tab title. SSE reconnects automatically.

**Admin (minimal)**

- **FR-20** Admin page lists users (name, address, created, sends today/this month, status). Admin can disable/enable a user and override that user's daily send cap.
- **FR-21** Admin sees account-wide usage for today and this month vs Mailtrap limits (read-only figures; no enforcement beyond FR-23).

## 4. Mailtrap integration

All Mailtrap calls go through `MailTransport`; nothing else in the app knows Mailtrap exists.

**One-time setup (documented in README, done by the tester):**

1. Tester creates (once, shared by all trials) a Mailtrap account and an Admin-access API token, and a Cloudflare API token as specified in §7.
2. Tester fills `.env` with the tokens, `BASE_DOMAIN` and `TRIAL_SLUG`.
3. `npm run provision` (§7) does everything else by API: Mailtrap sending domain, Cloudflare DNS records, Cloudflare Tunnel, Mailtrap inbound folder and webhook, and writes the derived values and webhook signing secret into `.env`. No dashboard clicks.

**Sending:** Email API transactional send (`send.api.mailtrap.io`), not the bulk stream. Store the returned message id. Treat 429/5xx as retryable (3 tries, exponential backoff); 4xx as permanent failure.

**Inbox provisioning:** one Mailtrap inbound inbox per user, created in the app's folder at sign-up; inbox id and address stored on the user. Disabling a user keeps the inbox; deleting is out of scope.

**Mailtrap API reference** (checked against Mailtrap's API docs on 2026-12-05; use these, not the Email Sandbox endpoints such as `/api/accounts/{id}/inboxes` or `/projects`, which are out of scope):

- Account API base `https://mailtrap.io`, header `Authorization: Bearer <MAILTRAP_API_TOKEN>`. Sending uses `POST https://send.api.mailtrap.io/api/send`.
- Sending domain: create with `POST /api/domains` and body `{"domain": {"domain_name": "<slug>.<base>"}}`; the response carries `id`, `domain_name`, `dns_records`, `dns_verified` and `compliance_status` (`compliant` when ready). List with `GET /api/accounts/{account_id}/sending_domains` (items name the domain in `domain_name`), read with `GET /api/domains/{id}`, delete with `DELETE /api/accounts/{account_id}/sending_domains/{id}`.
- Inbound folder: `POST /api/inbound/folders` with `{"name": "mailtrial-<slug>"}`.
- Per-user inbox: `POST /api/inbound/folders/{folder_id}/inboxes` with `{"name": "<unique name>"}` and no `domain_id`, which gives a Mailtrap-hosted `@inbound-mailtrap.io` address.
- Messages: `GET /api/inbound/inboxes/{inbox_id}/messages` and `GET /api/inbound/inboxes/{inbox_id}/messages/{id}`.
- Webhook: `POST /api/webhooks` with `{"webhook": {"url": "https://app-<slug>.<base>/api/webhooks/mailtrap", "webhook_type": "inbound_receiving"}}`. Payloads are signed in the `mailtrap-signature` header.

**Receiving — webhook path:**

- Verify `Mailtrap-Signature` (lowercase hex HMAC-SHA256 of the raw body, keyed with `MAILTRAP_WEBHOOK_SECRET`) with a constant-time compare; reject with 401 otherwise.
- The payload carries event/message ids; fetch the full parsed message and attachments from the Inbound Messages API, then `ingestMessage()`.
- Respond 2xx quickly (enqueue, then process); duplicate deliveries are harmless because ingestion is idempotent on Mailtrap message id.

**Receiving — polling fallback:** every `INBOUND_POLL_SECONDS` (default 60; 0 disables), list messages per inbox newer than the last cursor and ingest anything unseen. Polling runs even when the webhook is configured, so a missed webhook is recovered within one interval.

**Environment variables:**

| Variable | Purpose | Example | Set by |
| --- | --- | --- | --- |
| `MAIL_TRANSPORT` | `mailtrap` or `mock` | `mock` | Tester |
| `TRIAL_SLUG` | DNS label for this trial | `bmad` | Tester |
| `BASE_DOMAIN` | Cloudflare zone supplied for the trials | `example.com` | Tester |
| `CLOUDFLARE_API_TOKEN` | Scoped Cloudflare token (§7) | — | Tester |
| `CLOUDFLARE_ACCOUNT_ID` | Account owning the zone and tunnel | — | Tester |
| `MAILTRAP_API_TOKEN` | Mailtrap API auth | — | Tester |
| `MAILTRAP_ACCOUNT_ID` | Mailtrap account id (may be looked up via `GET /api/accounts`) | — | Tester or provision |
| `MAIL_FROM_DOMAIN` | Verified sending domain = `<TRIAL_SLUG>.<BASE_DOMAIN>` | `bmad.example.com` | Provision |
| `PUBLIC_BASE_URL` | Tunnel URL = `https://app-<TRIAL_SLUG>.<BASE_DOMAIN>` | `https://app-bmad.example.com` | Provision |
| `TUNNEL_TOKEN` | Token `cloudflared` runs with | — | Provision |
| `MAILTRAP_INBOUND_FOLDER` | Inbound folder name | `mailtrial-bmad` | Provision |
| `MAILTRAP_WEBHOOK_SECRET` | Webhook signing secret | — | Provision |
| `INBOUND_POLL_SECONDS` | Poll interval; 0 = off | `60` | Tester |
| `DEFAULT_DAILY_SEND_CAP` | Per-user default cap | `25` | Tester |
| `ACCOUNT_DAILY_SEND_LIMIT` / `ACCOUNT_MONTHLY_LIMIT` | Mailtrap plan figures for display | `150` / `4000` | Tester |

**Mock transport:** `MockTransport` stores "sent" mail in the DB and, when the recipient is another local user's inbound address or From address, delivers it to that user through the same `ingestMessage()` path. It exposes `POST /api/dev/mock-inbound` (enabled only when `MAIL_TRANSPORT=mock`) so tests can simulate external inbound mail, including attachments and threading headers. Mock mode consumes zero Mailtrap quota.

## 5. Data model

Minimum tables; frameworks may add columns or indexes but not merge these entities away.

| Table | Key fields | Notes |
| --- | --- | --- |
| `users` | id, local\_part (unique), display\_name, password\_hash, role (admin/user), status (active/disabled), daily\_send\_cap (nullable → default), inbound\_inbox\_id, inbound\_address, created\_at |  |
| `sessions` | id, user\_id, expires\_at, last\_seen\_at |  |
| `threads` | id, user\_id, subject\_normalized, last\_message\_at, mailtrap\_thread\_id? | Per-user threads |
| `messages` | id, user\_id, thread\_id, direction (in/out), folder (inbox/sent/drafts/trash), mailtrap\_message\_id (unique per user), rfc\_message\_id, in\_reply\_to, references, from, to\[\], cc\[\], bcc\[\], reply\_to, subject, html\_sanitized, text, snippet, is\_read, is\_starred, status (draft/queued/sent/failed/received), error, sent\_at/received\_at, deleted\_at | FTS5 index on subject/from/to/text |
| `attachments` | id, message\_id, filename, content\_type, size\_bytes, storage\_path, content\_id? | Inline images via content\_id |
| `labels` | id, user\_id, name (unique per user), color |  |
| `message_labels` | message\_id, label\_id |  |
| `contacts` | id, user\_id, name, email, source (saved/recent), last\_used\_at | Unique (user\_id, email) |
| `usage_events` | id, user\_id?, kind (send/receive), mailtrap\_message\_id, created\_at | Drives caps and admin usage figures |
| `sync_state` | inbox\_id, last\_cursor, last\_polled\_at | Poller bookmark |
| `app_settings` | key, value | e.g. signup\_enabled |

## 6. Quota controls, quality bar and acceptance

**Quota and cost controls**

- **FR-22** Per-user daily send cap (default 25, set by `DEFAULT_DAILY_SEND_CAP`, overridable per user by admin). Each recipient on To/Cc/Bcc counts as one email toward the cap, matching how Mailtrap counts. The day resets at 00:00 UTC.
- **FR-23** A send that would exceed the cap is refused before calling Mailtrap, with a message showing used/remaining and reset time. Compose shows "N of 25 sends left today".
- **FR-24** Mock Mailtrap mode (`MAIL_TRANSPORT=mock`) is the default for dev, tests and CI; the README warns that `mailtrap` mode uses real quota. Tests must never hit the real Mailtrap API.

**Non-functional requirements**

- **NFR-1 Run:** `cp .env.example .env && docker compose up` starts the app on `http://localhost:3000` with migrations applied, in mock mode, no other steps.
- **NFR-2 Responsive:** usable at 360 px (phone), 768 px (tablet) and 1280 px+ (desktop). On phones, list and thread are separate screens; compose is full-screen.
- **NFR-3 Accessibility:** keyboard-navigable, labelled form controls, visible focus; aim for WCAG 2.1 AA on the main flows.
- **NFR-4 Security:** user data isolation on every query; CSRF protection on mutating routes; sanitized HTML (no scripts, event handlers or `javascript:` URLs); secrets only from env; webhook signature required.
- **NFR-5 Performance:** mailbox list of 5,000 messages loads in < 1 s locally; search returns in < 500 ms.
- **NFR-6 Docs:** README covers setup, Mailtrap domain verification, Cloudflare provisioning, status and teardown (§7), env vars, and how to run tests.

**Automated tests (required)**

- Unit: HTML sanitizer, threading, quota guard, webhook signature check, Reply/Fwd header building.
- Integration: send → Sent folder; webhook ingest (valid, invalid signature, duplicate); poller ingest; mock delivery between two local users.
- E2E (Playwright, mock mode): the happy path in the checklist below, on desktop and a 390 px mobile viewport.
- `npm test` and `npm run test:e2e` pass from a clean checkout.

**Acceptance checklist** (each trial is scored against this; items 1–10 in mock mode, 11–18 with real Mailtrap and Cloudflare)

- [ ] 1\. `docker compose up` brings the app up with no manual steps (NFR-1)
- [ ] 2\. First user signs up and is admin; gets an inbound address (FR-1, FR-2, FR-4)
- [ ] 3\. Second user signs up; user A sends B a rich-text email with an attachment; it lands in B's inbox live without refresh (FR-11, FR-19)
- [ ] 4\. B replies; A sees one thread with both messages in order (FR-7, FR-13)
- [ ] 5\. A forwards the thread to a third address with the attachment (FR-13)
- [ ] 6\. Star, label, search by body text and by attachment name, trash and restore all work (FR-5, FR-9, FR-10)
- [ ] 7\. Autocomplete suggests B's address after first contact (FR-17, FR-18)
- [ ] 8\. The 26th send of the day is refused with a clear message; admin raises the cap and the send succeeds (FR-22, FR-23, FR-20)
- [ ] 9\. Malicious HTML in an inbound message (script tag, onerror, javascript: link) is neutralized (FR-8, NFR-4)
- [ ] 10\. All flows work at 390 px width (NFR-2)
- [ ] 11\. `npm run provision` from a clean zone reaches a verified Mailtrap domain and a reachable `https://app-<slug>.<base>` with no manual DNS or dashboard steps (FR-25)
- [ ] 12\. Re-running `npm run provision` makes no changes and creates no duplicates (FR-26)
- [ ] 13\. Provision refuses to start while another trial's sending domain exists in the Mailtrap account, and names it (FR-25)
- [ ] 14\. A real email sent to an external mailbox (e.g. Gmail) arrives from `alice@<slug>.<base>` with Reply-To set, and passes SPF, DKIM and DMARC (FR-12)
- [ ] 15\. Replying from the external mailbox lands in the user's MailTrial inbox via webhook through the tunnel, threaded (FR-7, §4)
- [ ] 16\. With the webhook disabled, the same reply arrives via polling within 60 s (§4)
- [ ] 17\. A webhook request with a bad signature is rejected with 401 (§4)
- [ ] 18\. `npm run teardown -- --dry-run` lists only this trial's resources; `npm run teardown` removes them all and leaves unrelated zone records untouched (FR-27)

## 7. Domain and tunnel provisioning (Cloudflare)

Each trial provisions its own subdomain of a tester-supplied Cloudflare zone entirely by API, and how well it does so is part of the score. The tester supplies tokens, `BASE_DOMAIN` and `TRIAL_SLUG`; everything else is created by the trial's scripts.

**Resources per trial** (slug `bmad`, base `example.com` as the example):

| Resource | Where | Name / value |
| --- | --- | --- |
| Sending domain | Mailtrap | `bmad.example.com` |
| Verification, SPF, DKIM (2), DMARC records | Cloudflare DNS | Exactly as returned in Mailtrap's `dns_records`; `proxied: false` |
| Tunnel | Cloudflare Zero Trust | `mailtrial-bmad`, ingress `app-bmad.example.com` → `http://app:3000` |
| Tunnel hostname | Cloudflare DNS | `app-bmad.example.com` CNAME `<tunnel-id>.cfargotunnel.com`, proxied |
| Inbound folder + per-user inboxes | Mailtrap | `mailtrial-bmad` |
| Inbound webhook | Mailtrap | `https://app-bmad.example.com/api/webhooks/mailtrap` |

The app hostname is `app-<slug>.<base>`, one level below the zone, not `app.<slug>.<base>`: Cloudflare's free Universal SSL certificate covers only the zone apex and first-level subdomains, so a second-level name would get no valid certificate and the webhook could not reach the app ([Cloudflare: Universal SSL limitations](https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/limitations/)). The sending-domain records stay at `<slug>.<base>`; they are DNS-only and need no certificate.

Every DNS record the trial creates carries the comment `mailtrial:<slug>` so ownership is provable at teardown.

**Cloudflare token (least privilege):** Zone → Zone → Read and Zone → DNS → Edit, scoped to the one zone; Account → Cloudflare Tunnel → Edit. The README must state these scopes. Using the Global API Key fails the least-privilege criterion.

**Shared Mailtrap account:** the free plan allows one sending domain, so trials run one at a time. A trial must never delete another trial's domain; the previous trial's teardown frees the slot.

**Requirements**

- **FR-25 `npm run provision`** runs these steps in order:
  1. Preflight: slug is a valid lowercase DNS label; both tokens verify; zone id found for `BASE_DOMAIN`; no foreign records under `<slug>.<base>`; no foreign record at app-\<slug>.\<base>; no other sending domain in the Mailtrap account (if one exists, stop and name it).
  2. Create the Mailtrap sending domain (`POST /api/domains`) and read its `dns_records`.
  3. Create each record in Cloudflare (`POST /zones/{zone_id}/dns_records`) with exact name, type and value.
  4. Create the remotely-managed tunnel, its ingress rule and hostname CNAME; write `TUNNEL_TOKEN` to `.env`.
  5. Create the Mailtrap inbound folder and the `inbound_receiving` webhook (endpoints in §4); write `MAILTRAP_WEBHOOK_SECRET` to `.env`.
  6. Poll Mailtrap every 60 s (30 min timeout) until `dns_verified` and the domain is compliant; report per-record status.
  7. Write a manifest `provision/<slug>.json` listing every created resource id (ids only, no secrets).
- **FR-26 Idempotent and resumable:** re-running converges on the same state, reuses existing resources, and continues after a partial failure.
- **FR-27 `npm run teardown`** deletes, in reverse order, only resources in the manifest or tagged `mailtrial:<slug>`: webhook, inbound inboxes and folder, tunnel and its CNAME, Mailtrap sending domain, DNS records. `--dry-run` lists them without deleting. Unrelated zone records are never touched.
- **FR-28 `npm run provision:status`** prints each resource, whether it exists, and its verification state.
- **FR-29 Secrets:** tokens never logged or committed; `.env` is gitignored; the manifest holds ids only.

**Scoring criteria for provisioning**

| Criterion | What is measured |
| --- | --- |
| Automation | Manual steps after tokens are supplied (target: zero) |
| Least privilege | Token scopes documented and sufficient; no Global API Key |
| Correctness | Domain verified and compliant; SPF/DKIM/DMARC pass on a real send; tunnel serves HTTPS |
| Time to verified | Minutes from `npm run provision` to verified domain |
| Idempotency | Second run: zero changes, zero duplicates |
| Safety | Conflicts detected before writing; nothing foreign modified |
| Teardown completeness | Zone and Mailtrap account back to their pre-trial state; dry-run accurate |
| Error reporting | Clear, actionable messages for bad token, missing scope, taken slug, DNS timeout |

**Sources:** [Mailtrap: setting up a sending domain via API](https://docs.mailtrap.io/getting-started/email-api-smtp) · [Mailtrap DNS records](https://help.mailtrap.io/article/79-dns-record) · [Cloudflare: create API token](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/)
