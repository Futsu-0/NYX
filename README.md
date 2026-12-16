# NYX

NYX is a lightweight movie and TV discovery app built with vanilla JavaScript, HTML and CSS. It uses [The Movie Database (TMDB)](https://www.themoviedb.org/) for catalogue data.

## Current architecture

- `index.html` — application shell and navigation.
- `app.js` — hash-based navigation, discovery, search, title details and VidQueen playback.
- `api.js` — centralized TMDB requests and image helpers.
- `storage.js` — profile-aware watchlists and viewing history.
- `account.js` — optional Supabase authentication and cloud sync.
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

## Playback

NYX supports multiple third-party iframe playback providers. The playback page includes a server selector and remembers the last selected provider on the current browser:

- **VidQueen** — `https://vidqueen.st/embed/movie/{TMDB_ID}` and `/embed/tv/{TMDB_ID}/{SEASON}/{EPISODE}`.
- **Viduki (API 1)** — `https://www.viduki.net/1/movie/{TMDB_ID}` and `/1/tv/{TMDB_ID}/{SEASON}/{EPISODE}`.
- **Vidy** — `https://vidy.st/movie/{TMDB_ID}` and `/tv/{TMDB_ID}/{SEASON}/{EPISODE}`.
- **VidNest** — `https://vidnest.fun/movie/{TMDB_ID}` and `/tv/{TMDB_ID}/{SEASON}/{EPISODE}`.
- **Vidora** — `https://vidora.ac/movie/{TMDB_ID}` and `/tv/{TMDB_ID}/{SEASON}/{EPISODE}`.

The season and episode selectors rebuild the selected provider's embed when an episode changes. Provider playback, availability, advertisements and controls remain under each provider's control. NYX does not host, download, proxy, extract or decrypt provider streams. Use services and media only where you have the necessary rights and in accordance with applicable terms and law.

**0VidAds is not enabled yet:** its documentation URL was inaccessible during integration, so its movie/TV URL format could not be verified. It appears as a disabled entry until its official embed examples can be confirmed.

## Accounts and data

Optional Supabase Auth supports Google OAuth and email/password. Configure `supabaseUrl` and `supabaseAnonKey` in local `config.js`, run `supabase/schema.sql` in the Supabase SQL editor, and enable Google as an Auth provider in Supabase. The Supabase publishable key is public by design; never put a service-role/secret key in browser code.

Cloud sync retains watchlists, profiles and appearance preferences. Obsolete playback-provider settings are ignored during account-data migration.

## Security

A TMDB key previously appeared in committed browser-side source. Treat it as compromised and rotate it in your TMDB account. Removing it from the latest files does not erase it from Git history.

The current app uses the same-origin TMDB proxy by default; keep `TMDB_API_KEY` in the server environment. Never commit local `config.js`, a TMDB key, or a Supabase service-role/secret key.

## Attribution

This product uses the TMDB API but is not endorsed or certified by TMDB.
