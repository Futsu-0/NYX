# NYX

NYX is a lightweight movie and TV discovery app built with vanilla JavaScript, HTML and CSS. It uses [The Movie Database (TMDB)](https://www.themoviedb.org/) for catalogue data and artwork.

## Current architecture

- `index.html` — the single application shell and navigation.
- `app.js` — hash-based navigation, page rendering, search, title details and UI interactions.
- `api.js` — centralized TMDB requests, response errors and image URL helpers.
- `storage.js` — validated, versioned local watchlist storage.
- `nyx.css` — responsive dark interface, cards, dialogs and loading/error states.
- `config.example.js` — safe template for local API configuration.
- `config.js` — your local key configuration; ignored by Git.
- `.gitignore` — excludes credentials and generated/editor files.

The previous separate page files and global scripts have been retired from the active app. The project has no build step or package dependencies.

## Run locally

1. Create a TMDB API key in your TMDB account.
2. Copy `config.example.js` to `config.js`.
3. Put your key in the `tmdbApiKey` value in `config.js`.
4. From the project directory, start a local server:

   ```bash
   python3 -m http.server 8000
   ```

5. Open [http://localhost:8000](http://localhost:8000).

Do not open `index.html` directly as a file: JavaScript modules require an HTTP server.

## Security

A TMDB key previously appeared in committed browser-side source. Treat it as compromised and rotate it in your TMDB account. Removing it from the latest files does not erase it from Git history.

The local `config.js` is excluded from new commits, but any key used in browser JavaScript is still visible to visitors through developer tools and network requests. This setup is suitable for local development, not for keeping a production secret. Before public deployment, move TMDB requests behind a server-side function or proxy and store the key in an environment variable.

## Features

- Trending movies and series, anime discovery and top-rated movies.
- Multi-search for movies and TV series.
- Title detail dialog with overview, rating, cast and trailer when available.
- Add/remove titles from a local watchlist.
- Responsive layout for phones, tablets and desktops.
- Loading, empty, missing-configuration and API-error states.

## Notes and limitations

- Watchlist data is stored in the current browser only; it does not sync between devices.
- TMDB may return no poster, overview, cast or trailer for some titles.
- Search and discovery require a valid TMDB key and internet access.
- No automated test suite or browser-based end-to-end test is configured yet. Validate the app locally after adding your key and before deployment.

## Attribution

This product uses the TMDB API but is not endorsed or certified by TMDB.


## Playback and backend foundation

The title details page now has a **Play title** action that opens a dedicated, responsive NYX cinema page. This is currently a playback shell, not a source of full movies: it deliberately displays a clear unavailable-source state until an authorized provider is configured. The player layout is designed to host provider embeds or direct HLS/MP4 playback later without tying the interface to one provider.

A lightweight Node.js backend is included:

- `server.mjs` — built-in Node HTTP server; no framework or install step.
- `server/playback.js` — provider-independent playback resolver contract. It returns an explicit unavailable result until an authorized source adapter is configured.
- `/api/health` — backend health check.
- `/api/tmdb/*` — server-side TMDB proxy; reads `TMDB_API_KEY` from the environment and never sends it to the browser.
- `/api/playback/:type/:id` — playback-source resolution endpoint.

### Run the backend locally

Install Node.js 18 or newer, then set your TMDB key in the environment (do not commit it):

PowerShell:
```powershell
$env:TMDB_API_KEY="YOUR_TMDB_API_KEY"
npm run server
```

Linux/macOS:
```bash
TMDB_API_KEY="YOUR_TMDB_API_KEY" npm run server
```

Open `http://localhost:8000/api/health` to check the server. The existing static Live Server workflow and local `config.js` remain supported while migrating development to the backend. The current browser TMDB client has not yet been switched to the proxy, so the new proxy is available as the secure integration foundation rather than an enforced runtime dependency.

**Important:** no copyrighted movie sources are bundled, scraped, or fabricated. A provider adapter should only return playback URLs/embeds that NYX is authorized to use.


## Stremio-compatible add-ons

NYX includes a browser-side add-on manager that accepts user-supplied Stremio-compatible manifest URLs.

- `addons.js` validates and stores installed add-on manifests in the current browser's local storage.
- Settings includes the NYX Add-on Hub to install, enable, disable and remove add-ons.
- The player queries enabled add-ons for movie streams using the title's IMDb ID.
- For TV, the player lets the user choose a season and episode, then requests the Stremio `series` stream ID (`imdb_id:season:episode`).
- YouTube stream IDs (`ytId`) are embedded using YouTube's privacy-enhanced player. Direct HTTP(S) media URLs are passed to the browser video element. Subtitle tracks returned with direct streams are offered to the browser player.
- Torrent/info-hash results are detected but are not played directly; they need a compatible streaming server. HLS/DASH and unusual codecs depend on browser support and may need an additional playback engine.
- Add-ons must permit browser CORS requests. NYX fetches their JSON manifests and stream responses; it does not execute add-on JavaScript.
- Installed add-on URLs and metadata are stored locally in the browser. Add-ons may receive title lookups and can observe request metadata such as the user's IP address.

Only install add-ons you trust. Third-party add-ons and the sources they return are operated independently. NYX does not verify their licensing, safety, accuracy or availability, and a disclaimer does not remove legal responsibility. Users are responsible for complying with applicable laws and provider terms.


## Modern playback and optional cloud accounts

- The playback page uses Video.js with volume, playback speed, captions, picture-in-picture and fullscreen controls. It supports browser-playable files and HLS where the source allows cross-origin playback. A player cannot restore an audio track that is absent from a stream or decode unsupported codecs.
- YouTube embeds start with their own controls rather than forced autoplay, avoiding browser autoplay-with-audio restrictions.
- Optional Supabase Auth supports Google OAuth and email/password. Configure \`supabaseUrl\` and \`supabaseAnonKey\` in local \`config.js\`, run \`supabase/schema.sql\` in the Supabase SQL editor, and enable Google as an Auth provider in Supabase. The SQL uses per-user Row Level Security.
- After account setup, NYX syncs the user's watchlist, installed add-ons and appearance preferences. The Supabase anon key is public by design; never put a Supabase service-role key in browser code.

## Profiles, Continue Watching and recommendations

- Up to six profiles can live under one NYX login. Each profile has its own watchlist and viewing progress.
- Continue Watching records progress for browser-playable direct video sources and offers a resume entry on the home page. Progress is saved periodically; YouTube embeds and external-provider pages do not expose playback progress to NYX.
- The homepage can use genres from a profile's saved titles and viewing history to request a lightweight TMDB recommendation shelf. It falls back to the standard catalogue when there is not enough taste data.
- Profile data is included in the existing Supabase per-user cloud snapshot. The first profile migrates the older single watchlist when the new profile store is first opened.

## Production deployment

NYX is a Node 18+ application. A hosting platform should run `npm start` and provide these environment variables:

- `TMDB_API_KEY` — private TMDB API key used only by the server-side proxy.
- `SUPABASE_URL` — Supabase project URL.
- `SUPABASE_PUBLISHABLE_KEY` — Supabase publishable key (public client key; never use a service-role/secret key).
- `PORT` — supplied by most hosting platforms.
- `HOST=0.0.0.0` — bind to the platform's network interface.

The server generates `/config.js` from the Supabase public environment values when both are configured. The TMDB key is not sent to the browser. Direct TMDB-key fallback is restricted to localhost development. Configure the production site URL and OAuth redirect URL in Supabase Auth before enabling public sign-in.

The server adds basic security response headers and a per-IP in-memory request limit for TMDB proxy traffic. This is a lightweight baseline, not a substitute for a managed edge/WAF rate limiter, monitoring, backups, HTTPS termination, and review of your hosting platform's security settings. Use HTTPS in production. Do not commit local `config.js`, Supabase secrets, or API keys.

Before launch:
1. Rotate any TMDB key that has ever been committed or pasted into a public place.
2. Confirm Supabase Row Level Security and authenticated-user grants remain enabled using `supabase/schema.sql`.
3. Add the production domain to Supabase Auth's Site URL and allowed redirect URLs.
4. Verify sign-in, cross-device profile sync, add-on CORS, playback compatibility and mobile layout on the deployed domain.
5. Review the licensing and privacy implications of every third-party add-on users choose to install.
