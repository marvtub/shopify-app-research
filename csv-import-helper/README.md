# AI CSV Import Helper - Shopify App

AI-powered CSV validator that detects, explains, and auto-fixes Shopify CSV import errors with plain English explanations.

## Features

✅ **AI-Powered Error Detection**
- Detects missing headers, curly quotes, line ending issues, encoding problems
- Provides plain English explanations for each error
- Explains WHY errors happen (e.g., "Excel adds curly quotes by default")

✅ **One-Click Auto-Fix** (Coming in Phase 5)
- Converts curly quotes → straight quotes
- Fixes line endings (CRLF → LF)
- Removes trailing spaces
- Fixes UTF-8 encoding

✅ **Preview Before Import** (Coming in Phase 6)
- Shows how products will appear in Shopify
- Summary of creates/updates/skips
- Confirm before actual import

✅ **Validation History**
- Track all CSV validations
- Re-validate previous files
- Analytics on common errors

## Tech Stack

- **Framework:** Remix (Shopify's recommended framework)
- **UI:** Shopify Polaris Design System
- **Database:** SQLite with Prisma ORM
- **AI:** Anthropic Claude API
- **CSV Parsing:** PapaP parse
- **API:** Shopify GraphQL Admin API (uses LATEST_API_VERSION)

## Prerequisites

- Node.js 20+ installed
- Shopify Partner account
- Development store
- Anthropic Claude API key

## Quick Start

### 1. Install Dependencies

```bash
cd csv-import-helper
npm install
```

### 2. Configure Environment Variables

**Copy the example env file:**
```bash
cp .env.example .env
```

**Edit `.env` and add your credentials:**

```env
# Get these from your Shopify Partner Dashboard
# Note: Shopify CLI 3.0+ uses CLIENT_ID/CLIENT_SECRET naming
SHOPIFY_CLIENT_ID=your_client_id_here
SHOPIFY_CLIENT_SECRET=your_client_secret_here

# App URL - Auto-set by Shopify CLI during development
SHOPIFY_APP_URL=

# OAuth scopes
SCOPES=read_products,write_products

# Database (relative to prisma folder)
DATABASE_URL=file:./dev.sqlite

# Get from https://console.anthropic.com/
CLAUDE_API_KEY=your_claude_api_key_here

# Generate with: openssl rand -base64 32
SESSION_SECRET=your_random_secret_here
```

**Where to get your API keys:**

- **Shopify Client ID & Secret:**
  1. Go to https://partners.shopify.com
  2. Click **Apps** → Your app (or create a new app)
  3. Go to **Overview** tab
  4. Copy **Client ID** and **Client secret**

- **Claude API Key:**
  1. Go to https://console.anthropic.com/
  2. Click **API Keys**
  3. Create a new key or copy existing

### 3. Set Up Database

```bash
npx prisma generate
npx prisma db push
```

### 4. Link to Shopify App

```bash
npm run config:link
```

Follow the prompts to connect to your Shopify app in the Partner Dashboard.

### 5. Start Development Server

```bash
npm run dev
```

This will:
- Start the Remix development server
- Create a tunnel for local development
- Open the app in your development store
- Watch for file changes and auto-reload

## Setup Checklist

- [x] Project structure created
- [x] All configuration files generated
- [x] npm dependencies installed (658 packages)
- [x] Prisma client generated
- [x] SQLite database created (`prisma/dev.sqlite`)
- [x] Database schema applied (Session, Validation, ValidationError, ValidationFix tables)
- [ ] Environment variables configured (`.env`)
- [ ] Shopify app linked (`npm run config:link`)
- [ ] Development server running (`npm run dev`)

## Project Structure

```
csv-import-helper/
├── app/
│   ├── routes/
│   │   ├── app._index.tsx       # Dashboard
│   │   ├── app.upload.tsx        # CSV upload page
│   │   ├── app.validate.$id.tsx  # Validation results (TODO)
│   │   ├── app.preview.$id.tsx   # Import preview (TODO)
│   │   ├── app.history.tsx       # Validation history (TODO)
│   │   ├── auth.$.tsx            # Shopify auth
│   │   └── webhooks.tsx          # Webhook handlers
│   ├── services/
│   │   ├── csv-parser.server.ts  # CSV validation logic
│   │   ├── claude-ai.server.ts   # AI integration (TODO)
│   │   ├── auto-fix.server.ts    # Auto-fix engine (TODO)
│   │   └── shopify-import.server.ts # Product import (TODO)
│   ├── components/
│   │   └── (TODO: ErrorCard, CSVViewer, etc.)
│   ├── db.server.ts              # Prisma client
│   ├── shopify.server.ts         # Shopify configuration
│   └── root.tsx                  # App root with Polaris
├── prisma/
│   └── schema.prisma             # Database schema
├── public/                       # Static assets
├── package.json
├── shopify.app.toml              # Shopify app configuration
├── vite.config.ts                # Vite configuration
└── tsconfig.json                 # TypeScript configuration
```

## Current Implementation Status

### ✅ Completed (Phase 1-3)
- **Phase 1-2:** Foundation
  - Project scaffolding and configuration
  - Shopify authentication integration
  - Database schema with Prisma
  - CSV upload UI with Polaris DropZone
  - CSV parser detecting 10+ error types

- **Phase 3:** AI-Powered Explanations ✨
  - Claude AI service integration
  - Plain English error explanations
  - "Why it happens" context
  - "How to fix" guidance
  - "Impact" warnings
  - Beautiful validation results page
  - Grouped error display by type
  - Fallback explanations when AI unavailable

**Test it now:** Upload `sample-test.csv` to see AI explanations!

### 📋 TODO (Next Phases)
- **Phase 4:** Auto-fix engine (one-click fixes)
- **Phase 5:** Error display UI with CSV viewer
- **Phase 6:** Preview and import functionality
- **Phase 7:** Validation history page
- **Phase 8:** Testing and deployment

## Development Workflow

### Running Tests (TODO)
```bash
npm test
```

### Type Checking
```bash
npm run typecheck
```

### Building for Production
```bash
npm run build
```

### Deploying
```bash
npm run deploy
```

## API Documentation

### CSV Validation Errors

The app detects the following error types:

| Error Type | Description | Severity |
|------------|-------------|----------|
| `curly_quotes` | Curly quotes found instead of straight quotes | Error |
| `line_endings` | Wrong line ending format (CR or CRLF) | Warning/Error |
| `missing_headers` | Required headers are missing | Error |
| `empty_required_field` | Required field is empty | Error |
| `handle_too_long` | Handle exceeds 255 characters | Error |
| `sku_spacing` | SKU contains spaces | Warning |
| `header_spacing` | Header has extra spaces | Warning |
| `value_spacing` | Value has trailing/leading spaces | Warning |

## Best Practices

### Shopify API (from your docs/shopify-best-practices-2026.md)
- ✅ Using GraphQL Admin API (REST is deprecated)
- ✅ Session tokens via App Bridge
- ✅ HMAC validation on auth callbacks
- ✅ Webhook async processing
- ✅ Prisma session storage
- ✅ API version: LATEST_API_VERSION (auto-updated by Shopify packages)

### Security
- ✅ Environment variables for secrets
- ✅ Token encryption in database
- ✅ Shop parameter validation
- ✅ Timing-safe HMAC comparison

## Testing the App

Once the development server is running, test these features:

### 1. Dashboard (`/app`)
- Should show statistics (0 validations initially)
- Click "Upload CSV" button to navigate to upload page

### 2. Upload Page (`/app/upload`)
- Drag & drop a CSV file
- Click "Validate CSV"
- Should detect errors and redirect to validation results

### 3. Validation Results (`/app/validate/:id`)
- View grouped errors by type
- See plain-English AI explanations
- Check error severity badges (error/warning)
- Verify affected line numbers are listed

### 4. CSV Error Detection
The parser currently detects:
- Missing required headers (Title, Handle)
- Curly quotes (") vs straight quotes (")
- Line ending issues (CRLF, CR)
- Empty required fields
- Handle length > 255 characters
- SKUs with spaces
- Trailing/leading spaces in headers and values

**Sample CSV:** Use `sample-test.csv` (if available) to see AI explanations in action.

## Troubleshooting

### "Cannot find module '@prisma/client'"
```bash
npx prisma generate
```

### "Connection refused" or tunnel issues
- Make sure `npm run dev` is running
- Check that your Shopify app URL matches the tunnel URL shown in terminal
- Restart the dev server if needed

### Database errors
```bash
# Reset database (WARNING: deletes all data)
rm prisma/dev.sqlite
npx prisma db push
```

### Type errors after schema changes
```bash
# Regenerate Prisma client and types
npx prisma generate
npm run typecheck
```

### App won't load in development store
- Check that your tunnel URL is correctly set in `.env`
- Ensure `npm run dev` is running
- Verify app is installed in your development store
- Check browser console for authentication errors

## Resources

### Internal Documentation
- `CLAUDE.md` - Detailed development guide for this app
- `../docs/planning/initial-research.md` - Market validation and user pain points
- `../docs/planning/csv-import-helper-north-star.md` - Product vision and strategy
- `../docs/planning/shopify-best-practices-2026.md` - Shopify API patterns
- `docs/milestones/` - Development milestone documentation
- `../.claude/skills/shopify-app-development/SKILL.md` - Development guidance

### External Links
- [Shopify App Development](https://shopify.dev/docs/apps)
- [Remix Documentation](https://remix.run/docs)
- [Polaris Design System](https://polaris.shopify.com)
- [Anthropic Claude API](https://docs.anthropic.com)

## License

Private - For development only

## Next Steps

1. Configure environment variables (`.env`)
2. Run `npm install`
3. Run `npx prisma db push`
4. Run `npm run dev`
5. Complete Phase 3: Claude AI integration
6. Complete Phase 4: Error display UI

---

**Built with** ❤️ **using Shopify Remix, Polaris, and Claude AI**
