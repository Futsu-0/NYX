# NYX

NYX is a lightweight movie and TV discovery web app built with plain HTML, CSS and JavaScript. It uses The Movie Database (TMDB) API for catalogue data and poster artwork.

## Project layout

- `index.html` — home page shell and bottom/side navigation.
- `Index.js` — home-page data loading, featured title, navigation and shared page helpers.
- `Search.html` / `Search.js` — title search and TV-network discovery.
- `Watchlist.html` / `Watchlist.js` — saved titles, stored in browser local storage.
- `Settings.html` — currently a mostly static settings screen.
- `Netflix.css` — shared responsive styling.
- `Thumbnails/` — local image and icon assets.

The app currently has no package manager or build step. It is a static front-end project.

## Run locally

Use a local HTTP server rather than opening the HTML file directly. For example, from the project directory:

```bash
python3 -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000).

## API configuration and security

NYX currently calls TMDB directly from browser JavaScript. A TMDB API key has previously been committed in client-side source. Treat that key as public: rotate it in the TMDB account and do not reuse it.

A browser-only app cannot keep an API secret. For a production deployment, route TMDB requests through a small server-side function or backend that stores the key in an environment variable. Do not commit credentials, private tokens, or local environment files.

## Current maintenance notes

The codebase is an early vanilla-JavaScript implementation. Some screens are loaded into the home page dynamically while their scripts are also included as standalone page scripts. Before adding features, consolidate navigation and initialization so each screen has one clear entry point.

Other areas to address in the next cleanup passes:

1. Centralize TMDB request configuration and add consistent HTTP/API error handling.
2. Consolidate duplicated movie/TV detail and bookmark rendering.
3. Make watchlist reads/writes resilient to malformed or unavailable local storage.
4. Make page navigation, browser back/forward, and direct links behave consistently.
5. Add accessible labels, keyboard interaction, image fallbacks, and loading/empty/error states.
6. Replace the external icon-kit dependency with local or inline icons where practical.

## Status

This README documents the current structure and known technical debt. It does not claim that every screen or feature has been fully tested.
