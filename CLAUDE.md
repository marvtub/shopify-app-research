# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository Overview

This repository contains both market research for Shopify app ideas AND the implementation of the first app (AI CSV Import Helper).

**Structure:**
- `docs/planning/`: Strategic planning and market research documents
- `csv-import-helper/`: Active Shopify app implementation (Remix + TypeScript)
- `csv-import-helper/docs/milestones/`: Development milestone documentation
- `.claude/skills/`: Custom Claude Code skills for Shopify development

## Working with the App

### Common Commands

```bash
# Navigate to app directory
cd csv-import-helper

# Install dependencies
npm install

# Start development server (includes tunnel + hot reload)
npm run dev

# Type checking
npm run typecheck

# Database operations
npx prisma generate      # Generate Prisma client after schema changes
npx prisma db push       # Push schema changes to database
npx prisma studio        # Open database GUI

# Build for production
npm run build

# Deploy to Shopify
npm run deploy

# Link to Shopify app in Partner Dashboard
npm run config:link
```

### Initial Setup (First Time)

1. Create `.env` file from `.env.example`: `cp .env.example .env`
2. Add credentials (Shopify Client ID/Secret, Claude API key, session secret)
3. Run `npx prisma generate && npx prisma db push`
4. Run `npm run config:link` to connect to Shopify Partner app
5. Run `npm run dev` to start development

### Environment Variables

Required in `csv-import-helper/.env`:
- `SHOPIFY_CLIENT_ID` / `SHOPIFY_CLIENT_SECRET` - From Shopify Partner Dashboard (Shopify CLI 3.0+ naming)
- `SHOPIFY_APP_URL` - Auto-set by Shopify CLI during development
- `SCOPES` - OAuth scopes (currently: `read_products,write_products`)
- `DATABASE_URL` - SQLite path (default: `file:./dev.sqlite`)
- `CLAUDE_API_KEY` - From console.anthropic.com (optional)
- `SESSION_SECRET` - Generate with `openssl rand -base64 32`

## App Architecture

### Tech Stack

- **Framework:** Remix (file-based routing, server/client split)
- **UI:** Shopify Polaris Design System
- **Database:** SQLite + Prisma ORM
- **AI:** Anthropic Claude API
- **CSV:** PapaP parse library
- **API:** Shopify GraphQL Admin API (uses LATEST_API_VERSION)

### Project Structure

```
csv-import-helper/
├── app/
│   ├── routes/               # Remix file-based routes
│   │   ├── app._index.tsx    # Dashboard (main page)
│   │   ├── app.upload.tsx    # CSV upload page
│   │   ├── auth.$.tsx        # Shopify OAuth handler
│   │   └── webhooks.tsx      # Webhook endpoint (app/uninstalled)
│   ├── services/             # Business logic (server-only)
│   │   └── csv-parser.server.ts  # CSV validation engine
│   ├── db.server.ts          # Prisma client singleton
│   ├── shopify.server.ts     # Shopify API configuration
│   └── root.tsx              # App root with Polaris provider
├── prisma/
│   └── schema.prisma         # Database schema
├── shopify.app.toml          # Shopify app config
└── vite.config.ts            # Vite bundler config
```

### Key Architectural Patterns

**Remix Conventions:**
- Files in `app/routes/` are automatically routed
- Files ending with `.server.ts` are server-only (never bundled to client)
- Route files export `loader` (GET) and `action` (POST/PUT/DELETE) functions
- UI components returned from default export

**Shopify Integration:**
- `shopify.server.ts` creates authenticated Shopify API client
- Session tokens validated via App Bridge for embedded apps
- Webhooks processed at `/webhooks` with HMAC validation
- Database session storage via Prisma adapter

**Database Models:**
- `Session` - Shopify app sessions (required by Shopify)
- `Validation` - CSV validation history (one per file upload)
- `ValidationError` - Individual errors found (many per validation)
- `ValidationFix` - Auto-fixes applied (many per validation)

**File Flow:**
1. User uploads CSV in `app.upload.tsx`
2. CSV parsed by `csv-parser.server.ts` (detects errors)
3. Errors explained by Claude AI (TODO: Phase 3)
4. Results stored in `Validation` + `ValidationError` models
5. User views errors in split-screen UI (TODO: Phase 4)
6. User clicks "Auto-Fix" → fixes applied (TODO: Phase 5)
7. User previews + imports to Shopify (TODO: Phase 6)

### Current Implementation Status

**✅ Completed:**
- Shopify authentication and app scaffolding
- Database schema with Prisma
- CSV upload UI with Polaris DropZone
- CSV parser detecting: missing headers, curly quotes, line endings, empty fields, SKU/handle validation, trailing spaces

**🚧 In Progress:**
- Environment configuration

**📋 TODO (Next Phases):**
- Phase 3: Claude AI integration for error explanations
- Phase 4: Error display UI (split-screen CSV viewer)
- Phase 5: Auto-fix engine
- Phase 6: Preview and Shopify import
- Phase 7: Validation history page
- Phase 8: Testing and deployment

### CSV Error Types Detected

| Error Type | Severity | Description |
|------------|----------|-------------|
| `curly_quotes` | Error | Curly quotes (" ") instead of straight quotes |
| `line_endings` | Error/Warning | CRLF or CR instead of LF |
| `missing_headers` | Error | Required Shopify headers missing (Title, Handle) |
| `empty_required_field` | Error | Required field has no value |
| `handle_too_long` | Error | Handle exceeds 255 characters |
| `sku_spacing` | Warning | SKU contains spaces |
| `header_spacing` | Warning | Header has extra whitespace |
| `value_spacing` | Warning | Value has trailing/leading spaces |

## Shopify API Best Practices

When working on this app, follow patterns from `docs/planning/shopify-best-practices-2026.md`:

**GraphQL API:**
- Use GraphQL Admin API (REST is deprecated)
- API version: Uses `LATEST_API_VERSION` from @shopify/shopify-app-remix
- Request only needed fields to minimize query costs
- Use bulk operations for datasets >250 records

**Authentication:**
- Session tokens via App Bridge (embedded apps)
- 1-minute token lifetime - refresh on every API call
- HMAC validation on OAuth callbacks and webhooks
- Timing-safe comparison for HMAC

**Webhooks:**
- Respond within 5 seconds
- Process asynchronously with message queues
- Implement deduplication using webhook IDs
- Validate HMAC using raw body (not parsed JSON)

**Security:**
- Shop parameter validation: `/^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/`
- Minimal scopes (currently: `read_products,write_products`)
- Tokens encrypted in database via Shopify session storage
- Never expose API keys in client-side code

## Documentation Structure

### Planning Documents (`docs/planning/`)

- `initial-research.md` - Comprehensive market validation for three app ideas
- `csv-import-helper-north-star.md` - Complete product strategy, market research, and roadmap
- `shopify-best-practices-2026.md` - Technical reference for Shopify API patterns

### Implementation Documents

- `csv-import-helper/README.md` - App setup and quick start guide
- `csv-import-helper/CLAUDE.md` - Detailed development guide and architecture
- `csv-import-helper/docs/milestones/` - Development milestone tracking
  - `PHASE_3_COMPLETE.md` - AI explanations feature completion
  - `CODE_REVIEW.md` - Critical issues identified
  - `BLOCKING_BUGS_FIXED.md` - Resolutions for critical bugs

### Three Validated App Ideas

1. **AI CSV Import Helper** (Currently building) - 4/5 validation
2. **AI Contact Form Inbox Manager** - 4/5 validation
3. **Multi-Channel Inventory Sync** - 5/5 validation (most complex)

### When Updating Documentation

- Strategic planning changes go in `docs/planning/`
- Development milestones go in `csv-import-helper/docs/milestones/`
- Include user quotes and sources
- Quantify financial impact where possible
- Verify technical guidance against [shopify.dev](https://shopify.dev/docs)
- Keep API version current (uses LATEST_API_VERSION from Shopify packages)

## Development Workflow

### Making Changes to the App

1. Changes to database schema → `npx prisma db push` → `npx prisma generate`
2. Changes to routes → Auto-reload via Vite HMR
3. TypeScript errors → `npm run typecheck`
4. New dependencies → `npm install <package>`

### Testing Locally

- `npm run dev` creates HTTPS tunnel automatically
- App loads in development store at tunnel URL
- Changes hot-reload in browser
- Database browsable at `npx prisma studio`

### Common Issues

**App won't load:**
- Check tunnel URL in `.env` matches what Shopify CLI provides
- Verify app installed in development store
- Check console for auth errors

**Database errors:**
```bash
rm prisma/dev.sqlite
npx prisma db push
```

**Type errors:**
```bash
npx prisma generate
npm run typecheck
```

## Next Steps for Development

Based on `csv-import-helper/README.md`:

1. Complete environment variable configuration
2. Phase 3: Integrate Claude API for error explanations
3. Phase 4: Build error display UI with split-screen CSV viewer
4. Phase 5: Implement auto-fix engine
5. Phase 6: Add preview and Shopify product import
6. Phase 7: Build validation history page
7. Phase 8: Add tests and deploy to production

## References

### Internal Documentation
- App setup guide: `csv-import-helper/README.md`
- Development guide: `csv-import-helper/CLAUDE.md`
- Product strategy: `docs/planning/csv-import-helper-north-star.md`
- Shopify patterns: `docs/planning/shopify-best-practices-2026.md`
- Market validation: `docs/planning/initial-research.md`
- Navigation index: `docs/INDEX.md` (master documentation map)

### External Resources
- Shopify API: https://shopify.dev/docs
- Remix docs: https://remix.run/docs
- Polaris components: https://polaris.shopify.com
- Claude API: https://docs.anthropic.com
