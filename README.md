# NYX

NYX is a lightweight movie and TV discovery app built with vanilla JavaScript, HTML and CSS. It uses [The Movie Database (TMDB)](https://www.themoviedb.org/) for catalogue data.

## Current architecture

- `index.html` — application shell and navigation.
- `app.js` — hash-based navigation, discovery, search, title details and VidQueen playback.
- `api.js` — centralized TMDB requests and image helpers.
- `storage.js` — profile-aware watchlists, episode-level Continue Watching and viewing history.
- `account.js` — optional Supabase authentication, automatic cloud sync and reconnect retry.
- `nyx.css` — responsive interface and playback styling.
- `server.mjs` — lightweight Node server and server-side TMDB proxy.

## Run locally

1. Install Node.js 18 or newer.
2. Keep your local `config.js` beside `package.json` (it contains your Supabase project URL and publishable key; it is ignored by Git).
3. In PowerShell, set your private TMDB key and start the backend from the folder containing `package.json`:

   ```powershell
   $env:TMDB_API_KEY="YOUR_TMDB_API_KEY"
   npm.cmd start
   ```

4. Open [http://127.0.0.1:8000](http://127.0.0.1:8000). Keep PowerShell open while using NYX.

Do not open `index.html` directly as a file: JavaScript modules require an HTTP server.


## Deploy to Cloudflare Workers

The Cloudflare deployment serves the existing site as Workers Static Assets and runs a small Worker for the same-origin TMDB API proxy and runtime Supabase configuration. The original `server.mjs` remains available for local Node.js development and as a fallback deployment option.

### Local Cloudflare preview

1. Install Node.js 18 or newer.
2. Copy `.dev.vars.example` to `.dev.vars` and fill in your rotated TMDB API key, Supabase project URL and Supabase publishable/anon key. Do not commit `.dev.vars`.
3. Sign in to Cloudflare through Wrangler, then start the local preview:

   ```powershell
   npm.cmd exec --yes --package=wrangler -- wrangler login
   Copy-Item .dev.vars.example .dev.vars
   npm.cmd exec --yes --package=wrangler -- wrangler dev
   ```

4. Open the local URL printed by Wrangler. Check the homepage, search, title details, playback provider selection, Google sign-in and account sync.

### First deployment

1. In the project root, authenticate Wrangler with the Cloudflare account that should own NYX.
2. Add the three values as Worker secrets. Wrangler prompts for each value; enter them directly in the terminal and never paste them into source files or chat:

   ```powershell
   npm.cmd exec --yes --package=wrangler -- wrangler secret put TMDB_API_KEY
   npm.cmd exec --yes --package=wrangler -- wrangler secret put SUPABASE_URL
   npm.cmd exec --yes --package=wrangler -- wrangler secret put SUPABASE_ANON_KEY
   ```

3. Deploy:

   ```powershell
   npm.cmd exec --yes --package=wrangler -- wrangler deploy
   ```

4. Open the `workers.dev` URL printed by Wrangler and verify `/api/health`, homepage loading, TMDB search/details, playback and Supabase authentication.

The Supabase publishable/anon key is designed to be used by browser clients, but it is supplied at runtime so the repository does not need a project-specific config file. Never use a Supabase service-role/secret key here. Add the deployed `workers.dev` origin to Supabase Auth's allowed redirect URLs and set the Supabase Site URL appropriately before testing Google sign-in.

The Worker caches successful TMDB responses at Cloudflare's edge using the same endpoint-specific TTLs as the Node server. A small per-isolate cache also supports request deduplication and stale fallback during brief TMDB failures. Cloudflare's free plan limits still apply; monitor Worker requests and CPU usage in the Cloudflare dashboard. Static asset delivery is handled separately by Workers Static Assets.

If a TMDB API key has ever been exposed in a chat, browser bundle or public commit, rotate it before deployment. Put only the new key into the Wrangler secret prompt.

## Playback

NYX supports multiple third-party iframe playback providers. The playback page includes a server selector and remembers the last selected provider on the current browser:

- **VidQueen** — `https://vidqueen.st/embed/movie/{TMDB_ID}` and `/embed/tv/{TMDB_ID}/{SEASON}/{EPISODE}`.
- **Viduki (API 1)** — `https://www.viduki.net/1/movie/{TMDB_ID}` and `/1/tv/{TMDB_ID}/{SEASON}/{EPISODE}`.
- **Vidy** — `https://vidy.st/movie/{TMDB_ID}` and `/tv/{TMDB_ID}/{SEASON}/{EPISODE}`.
- **VidNest** — `https://vidnest.fun/movie/{TMDB_ID}` and `/tv/{TMDB_ID}/{SEASON}/{EPISODE}`.
- **Vidora** — `https://vidora.ac/movie/{TMDB_ID}` and `/tv/{TMDB_ID}/{SEASON}/{EPISODE}`.
- **VidStuck** — `https://vidstuck.cc/embed/movie/{TMDB_ID}` and `/embed/tv/{TMDB_ID}/{SEASON}/{EPISODE}`.

The season and episode selectors rebuild the selected provider's embed when an episode changes. Provider playback, availability, advertisements and controls remain under each provider's control. NYX does not host, download, proxy, extract or decrypt provider streams. Use services and media only where you have the necessary rights and in accordance with applicable terms and law.

## FEBBox connection

Settings → Integrations still lets you verify and save a FEBBox UI token on this device. The server also keeps the FEBBox resolve endpoint and `febbox-shares.json` for later use. NYX's own video player was removed; playback uses the iframe providers above.

## Accounts and data

Optional Supabase Auth supports Google OAuth and email/password. Configure `supabaseUrl` and `supabaseAnonKey` in local `config.js`, run `supabase/schema.sql` in the Supabase SQL editor, and enable Google as an Auth provider in Supabase. The Supabase publishable key is public by design; never put a service-role/secret key in browser code.

Cloud sync retains all profiles, each profile’s watchlist and viewing history, plus appearance preferences. Local changes are queued automatically and retried when the browser reconnects. Profile data is isolated per profile and follows the signed-in account across devices. Obsolete playback-provider settings are ignored during account-data migration.

## Continue Watching and recommendations

NYX records the title and selected season/episode when the playback page opens or the selected episode changes. The Continue Watching shelf resumes at that episode, and users can mark an episode or film as watched. Third-party embeds do not generally expose their playback timestamp to NYX, so exact minute-and-second resume is not available unless a provider explicitly supports it. The home page also offers similar titles based on the most recently watched item and movie/series shelves based on genres in the active profile’s watchlist and history.

## Profiles

Use the profile chip in the top navigation or the Profiles panel in Settings to switch profiles, create new ones or remove profiles. Each profile has its own watchlist and viewing history. Up to six profiles are supported.

## Security

A TMDB key previously appeared in committed browser-side source. Treat it as compromised and rotate it in your TMDB account. Removing it from the latest files does not erase it from Git history.

The current app uses the same-origin TMDB proxy by default; keep `TMDB_API_KEY` in the server environment. Never commit local `config.js`, a TMDB key, or a Supabase service-role/secret key.

## Attribution

This product uses the TMDB API but is not endorsed or certified by TMDB.
