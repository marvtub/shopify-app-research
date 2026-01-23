# Troubleshooting: Shopify CLI Tunnel Issues

## Problem
`shopify app dev` defaults to `localhost:3000` instead of creating a Cloudflare tunnel, causing "localhost sent an invalid response" errors when accessing embedded apps.

## Solutions Attempted (None Worked)

### 1. Remove `application_url` from `shopify.app.toml`
- **Result:** `Validation errors: [application_url]: Valid URL is required`
- **Why:** Shopify CLI requires `application_url` to be present in config file

### 2. Set `application_url = ""`
- **Result:** `Validation errors: [application_url]: Invalid URL`
- **Why:** Empty string fails URL validation

### 3. Set `application_url = "https://placeholder.com"`
- **Result:** CLI output: `Using URL: https://placeholder.com`
- **Why:** CLI respects the config value instead of generating tunnel

### 4. Set `application_url = "https://csv-import-helper.trycloudflare.com"`
- **Result:** CLI output: `Using URL: https://csv-import-helper.trycloudflare.com`
- **Why:** CLI doesn't verify if URL is active, just uses config value

### 5. Run `npm run dev -- --reset`
- **Result:** `Failed to prompt: Create this project as a new app on Shopify?`
- **Why:** Requires interactive terminal (can't answer prompts in non-interactive mode)

### 6. Run `npm run dev -- --tunnel`
- **Result:** `Nonexistent flag: --tunnel`
- **Why:** Flag doesn't exist in Shopify CLI 3.89.0

### 7. Run `npm run dev -- --tunnel-url=cloudflare:trycloudflare`
- **Result:** `Invalid tunnel URL: cloudflare:trycloudflare. Valid format: "https://my-tunnel-url:port"`
- **Why:** CLI expects full URL, not shorthand syntax

### 8. Install `cloudflared` npm package
- **Result:** Package installed but CLI still uses localhost
- **Why:** CLI may not detect npm-installed cloudflared or needs system installation

### 9. Add `cloudflared` to PATH (`export PATH=$PATH:./node_modules/.bin`)
- **Result:** Still outputs `Using URL: https://example.com` (respects config)
- **Why:** PATH doesn't help if CLI decides to use config value

### 10. Set `application_url = "http://localhost:3000"`
- **Result:** CLI accepts it, but browser shows Mixed Content errors
- **Why:** Embedded apps require HTTPS, but local server is HTTP

### 11. Set `application_url = "https://localhost:3000"`
- **Result:** Validation passes, but connection fails
- **Why:** Server runs on HTTP, not HTTPS

### 12. Set `application_url = "https://example.com"`
- **Result:** CLI output: `Using URL: https://example.com`
- **Why:** CLI doesn't verify URL reachability, just uses config

### 13. Run `npm run dev:remix` separately
- **Result:** Server starts on `http://localhost:3000` but not integrated with Shopify CLI
- **Why:** Shopify CLI needs to manage the server to create tunnel

### 14. Run `npm run dev -- clean`
- **Result:** Cleans dev preview but doesn't fix tunnel generation
- **Why:** Only cleans store-side preview, doesn't affect tunnel logic

### 15. Run `shopify app dev --reset` directly
- **Result:** Autocorrected to `theme dev` and failed
- **Why:** Global Shopify CLI in PATH points to theme CLI; must use local app CLI via `npm run dev -- --reset`

### 16. Use manual Cloudflare tunnel (`cloudflared tunnel --url http://localhost:3000`)
- **Result:** Tunnel URL was created and DNS resolved, but Shopify embed still failed
- **Why:** Shopify CLI proxy returned `Invalid path` because it couldn't detect any web backend to route to

### 17. Use `--tunnel-url` with trycloudflare URL
- **Result:** CLI rejected URL without port, then failed with `EACCES` when using `:443`
- **Why:** CLI requires `https://host:port` format, and it tried to bind to port 443 locally

### 18. Run `npm run dev -- --verbose`
- **Result:** CLI logs: `Unable to decide project type as no web backend`
- **Why:** Missing web backend configuration (`shopify.web.toml` + `web_directories`) so proxy can't map routes

### 19. Remix dev server returned 500
- **Result:** `TypeError: Expected a string, got undefined` in SSR
- **Why:** Polaris `AppProvider` was missing a valid `i18n` dictionary

### 20. Tunnel URL returned 500/403 even when localhost worked
- **Result:** Cloudflare tunnel responded with 500/403; local `http://localhost:3000` worked
- **Why:** Vite host check rejected `*.trycloudflare.com` requests (403) which surfaced as 500 via tunnel

### 21. Tunnel URL loaded but app auth failed in iframe
- **Result:** App iframe still failed even when tunnel resolved
- **Why:** `SHOPIFY_APP_URL` in `.env` and `application_url` in `shopify.app.toml` were out of sync with the active tunnel

## Root Cause
There were two overlapping issues:
1. Shopify CLI could not detect a web backend (`Unable to decide project type as no web backend`), so the proxy returned `Invalid path` and the tunnel refused connections.
2. Remix SSR crashed due to missing Polaris `i18n`, causing 500s even when the dev server was up.

## Current Working State
- `shopify.app.toml` includes `web_directories = ["."]`
- New `shopify.web.toml` defines a backend web with `commands.dev = "npm run dev:remix"` and `port = 3000`
- `app/root.tsx` loads Polaris `en` translations for `AppProvider`
- `vite.config.ts` allows `*.trycloudflare.com` via `server.allowedHosts`
- `.env` uses the active tunnel URL for `SHOPIFY_APP_URL`
- Manual Cloudflare tunnel can be used if Shopify CLI tunnel fails



