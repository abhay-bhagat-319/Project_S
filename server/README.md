# Project_S Lifetime Ping Server

Minimal, open-source Cloudflare Worker + D1 counter that tracks unique lifetime installs for **Project_S** without collecting PII, IP logs, or analytics.

## How Data Is Handled

- **Stored (`lifetime_installs` table)**:
  - `install_hash` (`TEXT PRIMARY KEY`): a 64-char lowercase one-way SHA-256 hash computed on-device from `Settings.Secure.ANDROID_ID` with an app-specific domain prefix.
  - `first_seen_date` (`TEXT`): UTC date (`YYYY-MM-DD`) only.
- **Deduplication**: `INSERT OR IGNORE` ensures Clear Data, Uninstall + Reinstall, and Version Updates produce the exact same `install_hash` and are never counted twice.
- **Never Collected**: IP addresses, names, roll numbers, LDAP credentials, device models, or usage events.
- **Inspect Live**: Visiting `GET /` or `GET /stats` returns the live count and this exact data-handling summary in JSON.

## Anti-Exploitation Protections (Open-Source Hardening)

Because the repository and APK are open-source, the Worker applies multiple layers of protection **before** touching D1:

1. **Build-Time HMAC-SHA256 Signature (`PING_HMAC_SECRET`)**: Kept out of Git completely (stored only in Cloudflare Worker Secrets and GitHub Actions Secrets). Anyone reading the repo or compiling their own APK cannot forge valid pings.
2. **Per-Ping Proof-of-Work (`000` prefix) + 5-Minute Timestamp Window**: Client solves a fast non-blocking SHA-256 PoW once in a lifetime; prevents replay attacks and makes scripted flooding costly even if someone inspects a compiled binary.
3. **Ephemeral Edge Rate Limiter (`PING_RATE_LIMITER`)**: Limits each edge IP to 100 `POST /ping` requests per 60 seconds in Cloudflare edge memory (sized for shared campus Wi-Fi NAT) without writing IPs to D1 or logs.
4. **Daily New-Insert Circuit Breaker (`MAX_DAILY_NEW_INSTALLS`)**: Caps brand-new rows inserted per UTC day (`5000` in `wrangler.toml`, `2000` fallback in code) to protect D1's free-tier quota from unexpected abuse spikes.
5. **Strict 512-Byte Payload Cap**: Oversized or malformed payloads are rejected before JSON parsing or database queries.

## Deployment (Cloudflare Workers + D1 Free Tier)

1. Install dependencies and authenticate Wrangler:
   ```bash
   cd server
   npm install
   npx wrangler login
   ```
2. Create the D1 database and update `database_id` in `wrangler.toml`:
   ```bash
   npx wrangler d1 create project-s-lifetime-ping
   ```
3. Initialize the schema, set your random HMAC secret (e.g. `openssl rand -hex 32`), and deploy:
   ```bash
   npm run db:init
   npx wrangler secret put PING_HMAC_SECRET
   npm run deploy
   ```
4. Add two GitHub Actions repository secrets (or set `PING_SERVER_URL` in `mobile/src/constants/Config.ts`):
   - `PING_SERVER_URL` = your deployed `https://project-s-ping.<subdomain>.workers.dev` URL (or keep `PING_SERVER_URL` in `Config.ts` if you want users to be able to click **Visit Server** in-app, while keeping `PING_HMAC_SECRET` strictly secret!)
   - `PING_HMAC_SECRET` = the exact same random secret you gave `wrangler secret put PING_HMAC_SECRET`
