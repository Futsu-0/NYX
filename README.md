# NYX

NYX is a lightweight movie and TV discovery app built with vanilla JavaScript, HTML and CSS. It uses [The Movie Database (TMDB)](https://www.themoviedb.org/) for catalogue data and artwork.

## Current architecture

- `index.html` — application shell and navigation.
- `app.js` — hash-based navigation, discovery, search, title details and VidQueen playback.
- `api.js` — centralized TMDB requests and image helpers.
- `storage.js` — profile-aware watchlists and viewing history.
- `account.js` — optional Supabase authentication and cloud sync.
- `nyx.css` — responsive interface.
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

NYX embeds the VidQueen player in the playback page:

- Film: `https://vidqueen.st/embed/movie/{TMDB_ID}`
- TV episode: `https://vidqueen.st/embed/tv/{TMDB_ID}/{SEASON}/{EPISODE}`

NYX supplies the TMDB ID and, for series, the selected season and episode. The player is hosted and operated by VidQueen; playback availability, media delivery, player controls and episode progression are controlled by that provider. NYX does not download, proxy, extract or host the video stream. The embedded provider must permit framing from the NYX website's domain. Use the player only in accordance with the provider's terms and applicable law.

The TV page lets users choose a season and episode. Changing the episode reloads the embedded player for that selection. Playback progress and exact resume position are not available to NYX because the embedded player does not expose its internal playback state to this application.

## Accounts and data

Optional Supabase Auth supports Google OAuth and email/password. Configure `supabaseUrl` and `supabaseAnonKey` in local `config.js`, run `supabase/schema.sql` in the Supabase SQL editor, and enable Google as an Auth provider in Supabase. The Supabase publishable key is public by design; never put a service-role/secret key in browser code.

Cloud sync retains watchlists, profiles and appearance preferences. Legacy Stremio add-on settings are no longer used or synced.

## Security

A TMDB key previously appeared in committed browser-side source. Treat it as compromised and rotate it in your TMDB account. Removing it from the latest files does not erase it from Git history.

The current app uses the same-origin TMDB proxy by default; keep `TMDB_API_KEY` in the server environment. Never commit local `config.js`, a TMDB key, or a Supabase service-role/secret key.

## Attribution

This product uses the TMDB API but is not endorsed or certified by TMDB.
