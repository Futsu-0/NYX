# NYX

NYX is a lightweight movie and TV discovery app built with vanilla JavaScript, HTML and CSS. It uses [The Movie Database (TMDB)](https://www.themoviedb.org/) for catalogue data.

## Current architecture

- `index.html` — application shell, navigation and Video.js HTML player module.
- `app.js` — hash-based navigation, discovery, search, title details and playback-provider selection.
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

## Playback providers

The playback page offers three modes:

- **VidQueen** — embeds `https://vidqueen.st/embed/movie/{TMDB_ID}` or `https://vidqueen.st/embed/tv/{TMDB_ID}/{SEASON}/{EPISODE}`.
- **VidSrc** — embeds the current documented VidSrc host, `https://vidsrc.sh/embed/movie/{TMDB_ID}` or `https://vidsrc.sh/embed/tv/{TMDB_ID}/{SEASON}/{EPISODE}`. The VidSrc documentation identifies `vidsrc.sh` as its main embed domain.
- **Video.js** — NYX native player UI for a direct media URL supplied by the user, such as an authorized MP4 or WebM file. HLS playback depends on browser support and the available media adapter.

VidQueen and VidSrc run inside their own cross-origin iframes, so Video.js cannot replace their internal controls. Video.js is used for direct media URLs only. The Video.js HTML custom-element player is loaded from the official jsDelivr CDN; NYX remains a vanilla JavaScript app and does not use React.

For VidSrc, NYX listens only for documented playback messages from the exact `https://vidsrc.sh` origin and stores progress in the active profile. VidQueen does not currently expose a verified progress API to NYX. External provider availability, content, ads, controls and playback are operated by those providers. NYX does not download, proxy, extract, decrypt or host provider streams. Use services and media only where you have the necessary rights and in accordance with applicable terms and law.

## Accounts and data

Optional Supabase Auth supports Google OAuth and email/password. Configure `supabaseUrl` and `supabaseAnonKey` in local `config.js`, run `supabase/schema.sql` in the Supabase SQL editor, and enable Google as an Auth provider in Supabase. The Supabase publishable key is public by design; never put a service-role/secret key in browser code.

Cloud sync retains watchlists, profiles and appearance preferences. Legacy Stremio add-on settings are no longer used or synced and are cleared during account-data migration.

## Security

A TMDB key previously appeared in committed browser-side source. Treat it as compromised and rotate it in your TMDB account. Removing it from the latest files does not erase it from Git history.

The current app uses the same-origin TMDB proxy by default; keep `TMDB_API_KEY` in the server environment. Never commit local `config.js`, a TMDB key, or a Supabase service-role/secret key.

## Attribution

This product uses the TMDB API but is not endorsed or certified by TMDB.
