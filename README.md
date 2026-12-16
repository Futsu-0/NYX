# NYX

NYX is a lightweight movie and TV discovery app built with vanilla JavaScript, HTML and CSS. It uses [The Movie Database (TMDB)](https://www.themoviedb.org/) for catalogue data and artwork.

## Current architecture

- `index.html` — the single application shell and navigation.
- `app.js` — hash-based navigation, page rendering, search, title details and UI interactions.
- `api.js` — centralized TMDB requests, response errors and image URL helpers.
- `storage.js` — profile-aware watchlists and viewing history, with migration from the earlier single-list format.
- `nyx.css` — responsive dark interface, cards, dialogs and loading/error states.
- `config.example.js` — safe template for local API configuration.
- `config.js` — your local key configuration; ignored by Git.
- `.gitignore` — excludes credentials and generated/editor files.

The previous separate page files and global scripts have been retired from the active app. The project has no build step or package dependencies.

## Run locally

1. Install Node.js 18 or newer.
2. Keep your local `config.js` beside `package.json` (it contains your Supabase project URL and publishable key; it is ignored by Git).
3. In PowerShell, set your private TMDB key and start the backend from the folder containing `package.json`:

   ```powershell
   $env:TMDB_API_KEY="YOUR_TMDB_API_KEY"
   npm.cmd start
   ```

4. Open [http://127.0.0.1:8000](http://127.0.0.1:8000). Keep the PowerShell window open while using NYX.

Do not open `index.html` directly as a file: JavaScript modules require an HTTP server.

## Security

A TMDB key previously appeared in committed browser-side source. Treat it as compromised and rotate it in your TMDB account. Removing it from the latest files does not erase it from Git history.

The local `config.js` is excluded from new commits. The current app uses the same-origin Node proxy for TMDB requests; keep `TMDB_API_KEY` in the server environment. A TMDB key in browser config is only used as a localhost fallback and is visible to the browser. Never put a TMDB key or Supabase service-role/secret key in a public deployment.

## Features

- Trending movies and series, anime discovery and top-rated movies.
- Multi-search for movies and TV series.
- Title detail dialog with overview, rating, cast and trailer when available.
- Add/remove titles from a local watchlist.
- Responsive layout for phones, tablets and desktops.
- Loading, empty, missing-configuration and API-error states.

## Notes and limitations

- Profiles and viewing data are stored locally and included in the existing Supabase account snapshot when cloud sync is enabled.
- TMDB may return no poster, overview, cast or trailer for some titles.
- Search and discovery require a valid TMDB key and internet access.
- GitHub Actions runs JavaScript syntax checks and storage tests. A full browser-based end-to-end playback test still requires testing with real, authorized add-ons and source formats.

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

Open `http://127.0.0.1:8000/api/health` to check the server. The browser uses the same-origin TMDB proxy by default. A direct-key fallback is permitted only on localhost for development.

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


## Local NYX Media Service (FFmpeg companion)

The local development server automatically starts a companion process on `127.0.0.1:17890`. This follows the companion-service pattern used by Stremio Web, while keeping NYX's implementation independent of Stremio's private/internal service API.

### Windows setup

1. Install a trusted FFmpeg Windows build that includes **both** `ffmpeg.exe` and `ffprobe.exe`.
2. Add the folder containing those executables to your Windows `PATH`.
3. Close and reopen PowerShell so it picks up the updated PATH.
4. In the NYX project folder, run `npm.cmd start` as usual. The website server starts the local media companion automatically.
5. Open `http://127.0.0.1:17890/health` to confirm the companion reports `"ready": true`.

The companion exposes a small local HTTP API:
- `GET /health` — checks whether FFmpeg and FFprobe are available.
- `POST /probe` — inspects the codecs and container of a user-selected HTTP(S) stream.
- `GET /stream?url=...` — prepares fragmented MP4 for browser playback. H.264 video is copied when possible; other video codecs are converted to H.264, and non-AAC audio is converted to AAC stereo.

On a NYX playback page, **Try enhanced playback** uses the companion for a selected direct stream. Standard browser playback remains the default. The first version streams conversion output in real time and does not yet provide frame-accurate seeking in enhanced mode. Video conversion can be demanding on older computers; audio-only conversion is preferred whenever the source video is already H.264.

The companion binds only to loopback and accepts browser API calls from the local NYX development origins by default. It rejects non-HTTP(S) URLs and hosts that resolve to private network addresses. Add additional trusted website origins with `NYX_MEDIA_ALLOWED_ORIGINS` only when intentionally hosting NYX elsewhere. Do not expose the companion port directly to the internet. Some providers may require headers, cookies, DRM, or delivery methods that FFmpeg cannot access; those sources will still fail. Use only streams you are authorised to access.
