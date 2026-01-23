# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with the CSV Import Helper app.

## App Overview

**AI-Powered CSV Import Helper** - A Shopify app that validates product CSV files before upload, explains errors in plain English, and auto-fixes common issues.

**Status:** Phase 1-3 completed (validation engine, AI explanations, error display UI). Auto-fix and import features pending.

## Common Commands

```bash
# Development
npm run dev              # Start dev server with tunnel (includes hot reload)
npm run typecheck        # Run TypeScript type checking

# Database
npx prisma generate      # Generate Prisma client (after schema changes)
npx prisma db push       # Push schema changes to database
npx prisma studio        # Open database GUI

# Build & Deploy
npm run build            # Build for production
npm run deploy           # Deploy to Shopify (via Shopify CLI)

# Shopify CLI
npm run config:link      # Link to Shopify Partner app
npm run config:use       # Switch between app configs
npm run generate         # Generate new Shopify app components
```

### Initial Setup (if not already done)

1. `cp .env.example .env` - Create environment file
2. Add credentials to `.env` (see Environment Variables section)
3. `npm install` - Install dependencies
4. `npx prisma generate && npx prisma db push` - Setup database
5. `npm run config:link` - Link to Shopify app
6. `npm run dev` - Start development

## Architecture Overview

### Tech Stack

- **Framework:** Remix 2.14 (React meta-framework with file-based routing)
- **UI Library:** Shopify Polaris 13.11 (official Shopify design system)
- **Database:** SQLite + Prisma ORM 5.21
- **AI:** Anthropic Claude API (claude-3-5-sonnet-20241022)
- **CSV Parsing:** PapaP parse 5.4
- **Shopify API:** GraphQL Admin API via @shopify/shopify-api (uses LATEST_API_VERSION)

### Project Structure

```
app/
├── routes/                    # Remix file-based routing
│   ├── app._index.tsx        # Dashboard (/)
│   ├── app.upload.tsx        # CSV upload (/upload)
│   ├── app.validate.$id.tsx  # Validation results (/validate/:id)
│   ├── auth.$.tsx            # Shopify OAuth handler
│   └── webhooks.tsx          # Webhook endpoint
├── services/                 # Business logic (server-only)
│   ├── csv-parser.server.ts  # CSV validation engine
│   └── claude-ai.server.ts   # AI error explanations
├── db.server.ts              # Prisma client singleton
├── shopify.server.ts         # Shopify API config
└── root.tsx                  # App root with Polaris provider
prisma/
└── schema.prisma             # Database schema
```

### Remix Conventions

**File Naming:**
- `.server.ts` = Server-only code (never bundled to client)
- `.client.ts` = Client-only code
- `.tsx` = Route files (can export loader, action, default component)

**Route Exports:**
- `loader` = GET requests (data fetching)
- `action` = POST/PUT/DELETE requests (form submissions, mutations)
- `default` = React component (UI)

**Example Route Pattern:**
```typescript
// app/routes/app.upload.tsx
export async function loader({ request }) {
  // Runs on server for GET requests
  await authenticate.admin(request);
  return null;
}

export async function action({ request }) {
  // Runs on server for POST/PUT/DELETE
  const formData = await request.formData();
  // Process data, return response
}

export default function Upload() {
  // React component rendered on client
  return <Page>...</Page>;
}
```

### Data Flow Architecture

**Upload → Validation → Storage → Display**

1. **User uploads CSV** (`app.upload.tsx`)
   - Drag-and-drop Polaris DropZone
   - File submitted via FormData POST

2. **Server validates CSV** (`csv-parser.server.ts`)
   - PapaP parse parses CSV
   - Detects 8 error categories (encoding, headers, images, etc.)
   - Returns `ValidationResult` with errors/warnings

3. **AI explains errors** (`claude-ai.server.ts`)
   - Sends error types to Claude API
   - Gets plain-English explanations
   - Falls back to predefined explanations if API fails

4. **Data saved to database** (Prisma)
   - `Validation` record created
   - `ValidationError` records for each error
   - Linked by `validationId` foreign key

5. **User views results** (`app.validate.$id.tsx`)
   - Fetches validation + errors from database
   - Groups errors by type
   - Displays plain-English explanations with:
     - What it is (plainEnglish)
     - Why it happens (whyItHappens)
     - How to fix (howToFix)
     - Impact if not fixed (impact)

### Database Models (Prisma)

**Session** (Shopify required)
```prisma
model Session {
  id          String   @id
  shop        String
  accessToken String   // Encrypted by Shopify adapter
  // ... other Shopify session fields
}
```

**Validation** (CSV validation history)
```prisma
model Validation {
  id            String   @id @default(uuid())
  shop          String
  fileName      String
  fileSize      Int
  totalRows     Int
  totalErrors   Int
  totalWarnings Int
  status        String   // 'pending', 'validated', 'fixed', 'imported'
  errors        ValidationError[]
  fixes         ValidationFix[]
  createdAt     DateTime @default(now())
}
```

**ValidationError** (Individual errors found)
```prisma
model ValidationError {
  id           String   @id @default(uuid())
  validationId String
  lineNumber   Int
  column       String?
  errorType    String   // 'curly_quotes', 'missing_headers', etc.
  errorMessage String   // Plain English from AI
  severity     String   // 'error' or 'warning'
}
```

**ValidationFix** (Auto-fixes applied - not yet implemented)
```prisma
model ValidationFix {
  id            String   @id @default(uuid())
  validationId  String
  fixType       String
  description   String
  linesAffected Int
}
```

## Implemented Features (Phases 1-3)

### ✅ Phase 1: Core Validation Engine

**File:** `app/services/csv-parser.server.ts`

Detects 8 error categories:

1. **Curly Quotes** (35% of errors)
   - Detects: `[""'']` pattern
   - Message: "Found X curly quotes. Excel/Word insert these instead of straight quotes."

2. **Line Endings** (warnings/errors)
   - CRLF (Windows) → Warning
   - CR (old Mac) → Error
   - Prefers LF (Unix)

3. **Missing Headers** (25% of errors)
   - Required: `Title`, `Handle`
   - Validates against Shopify CSV spec

4. **Empty Required Fields**
   - Checks each row for empty Title/Handle

5. **Handle Length**
   - Max 255 characters (Shopify limit)

6. **SKU Spacing** (warnings)
   - Detects spaces in SKUs
   - Recommends hyphens/underscores

7. **Header Spacing** (warnings)
   - Detects leading/trailing spaces in headers

8. **Value Spacing** (warnings)
   - Detects leading/trailing spaces in values

**Returns:**
```typescript
{
  totalRows: number,
  errors: CSVError[],
  warnings: CSVError[],
  headers: string[],
  data: any[]
}
```

### ✅ Phase 2: AI Error Explanations

**File:** `app/services/claude-ai.server.ts`

**Claude API Integration:**
- Model: `claude-3-5-sonnet-20241022`
- Max tokens: 2000
- Groups errors by type to minimize API calls
- Returns structured explanations

**Explanation Structure:**
```typescript
{
  errorType: string,        // 'curly_quotes', etc.
  plainEnglish: string,     // "Your CSV contains curly quotes..."
  whyItHappens: string,     // "Excel adds these when..."
  howToFix: string,         // "Replace with Find & Replace..."
  impact: string            // "Shopify will reject this..."
}
```

**Fallback System:**
- Predefined explanations for all 9 error types
- Used when CLAUDE_API_KEY not set
- Used when API call fails
- Ensures app always works

### ✅ Phase 3: Error Display UI

**File:** `app/routes/app.validate.$id.tsx`

**Features:**
- Grouped errors by type (not by line)
- Collapsible cards for each error type
- Badge showing count (e.g., "23 occurrences")
- Plain-English explanations with emojis:
  - 💡 Why this happens
  - 🔧 How to fix it
  - ⚠️ Impact if not fixed
- List of affected lines (first 5, then "...and X more")
- Status banner (critical/warning/success)
- File info sidebar (name, size, rows, timestamp)

**Navigation:**
- "Upload New CSV" → back to upload
- "Preview Import" → (TODO) preview before import

### ✅ Phase 1-2: Dashboard & Upload

**Dashboard** (`app._index.tsx`):
- Statistics cards (total validations, errors fixed)
- Welcome card with CTA
- Recent 5 validations list
- "View All History" button (TODO: history page)

**Upload** (`app.upload.tsx`):
- Polaris DropZone (drag-and-drop)
- File size display
- Accepts only `.csv` files
- Shows validation checklist:
  - ✓ Missing/incorrect headers
  - ✓ Curly quotes vs straight quotes
  - ✓ Line ending issues
  - ✓ UTF-8 encoding problems
  - ✓ Invalid SKU formats
  - ✓ Missing required fields

## Pending Features (Phases 4-8)

### 📋 Phase 4: Auto-Fix Engine (Next Priority)

**Planned:** `app/services/auto-fix.server.ts`

Auto-fixes for high-frequency errors:

1. **Encoding Fixes** (35% of errors)
   - Convert to UTF-8
   - Replace curly quotes → straight quotes: `" " ' '` → `" " ' '`
   - Strip BOM (Byte Order Mark)

2. **Header Fixes** (25% of errors)
   - Trim header spaces
   - Add missing required headers (Title, Handle)
   - Reorder columns to match Shopify spec

3. **Line Ending Fixes**
   - Normalize to LF (`\n`)
   - Convert CRLF → LF
   - Convert CR → LF

4. **Value Fixes**
   - Trim leading/trailing spaces
   - Remove empty rows

5. **Handle Fixes** (5% of errors)
   - Auto-generate unique handles (append `-1`, `-2`)
   - Flag duplicates for merchant review

**UI Flow:**
1. Validation finds errors
2. Show "Auto-Fix Available" button
3. Click → preview before/after diff
4. Accept → download corrected CSV
5. Re-upload for validation

**Implementation Notes:**
- Use `diff` library for before/after visualization
- CSV transformation via PapaP parse
- Store fixes in `ValidationFix` model
- Audit trail of what changed

### 📋 Phase 5: Preview & Import

**Planned:** `app/routes/app.preview.$id.tsx`

**Features:**
- Show first 10 products as they'll appear
- Summary: "Will create 47 products, update 12, skip 3"
- Visual grid preview
- Confirm before import

**Import via Shopify API:**
```graphql
mutation productCreate($input: ProductInput!) {
  productCreate(input: $input) {
    product { id, title, handle }
    userErrors { field, message }
  }
}
```

**Considerations:**
- Rate limits: 2 requests/second
- Bulk operations for >250 products
- Progress bar during import
- Error handling for failed products

### 📋 Phase 6: Validation History

**Planned:** `app/routes/app.history.tsx`

**Features:**
- List all past validations
- Filter by date, status
- Re-validate button
- Delete old validations
- Export validation reports (PDF/HTML)

### 📋 Phase 7: Batch Validation

**Planned:** Multi-file upload

**Features:**
- Upload multiple CSVs at once
- Parallel validation
- Grouped results view

### 📋 Phase 8: Testing & Polish

- Unit tests (Vitest)
- E2E tests (Playwright)
- Error edge cases
- Performance optimization
- Shopify App Store submission

## Key Implementation Patterns

### Shopify Authentication

```typescript
// In every protected route
export async function loader({ request }) {
  const { session } = await authenticate.admin(request);
  // session.shop, session.accessToken available
}
```

**Session Storage:**
- Prisma adapter stores sessions in SQLite
- Auto-manages token refresh
- Shop parameter validated (must end with `.myshopify.com`)

### Error Handling Pattern

```typescript
try {
  const result = await validateCSV(content, fileName);
  // Process result
} catch (error) {
  console.error("Validation error:", error);
  return json({ error: "Failed to validate" }, { status: 500 });
}
```

### Database Queries

```typescript
// Create validation with errors
const validation = await db.validation.create({
  data: {
    shop: session.shop,
    fileName: file.name,
    totalRows: result.totalRows,
    // ...
  },
});

await db.validationError.createMany({
  data: errors.map(error => ({
    validationId: validation.id,
    lineNumber: error.line,
    errorType: error.type,
    // ...
  })),
});
```

### AI Integration Pattern

```typescript
// Graceful degradation
if (!process.env.CLAUDE_API_KEY) {
  console.warn("API key not set, using fallback");
  return generateFallbackExplanation(errorType);
}

try {
  const response = await anthropic.messages.create({...});
  return parseAIResponse(response);
} catch (error) {
  console.error("API error:", error);
  return generateFallbackExplanation(errorType);
}
```

## Environment Variables

Required in `.env`:

```bash
# Shopify App (from Partner Dashboard)
# Note: Shopify CLI 3.0+ uses CLIENT_ID/CLIENT_SECRET naming
SHOPIFY_CLIENT_ID=your_client_id_here
SHOPIFY_CLIENT_SECRET=your_client_secret_here

# App URL - Auto-set by Shopify CLI during development
SHOPIFY_APP_URL=

# OAuth scopes
SCOPES=read_products,write_products

# Claude AI (from console.anthropic.com)
CLAUDE_API_KEY=sk-ant-...

# Session encryption (generate with: openssl rand -base64 32)
SESSION_SECRET=your_random_secret_here

# Database (relative to prisma folder)
DATABASE_URL=file:./dev.sqlite
```

## Validation Logic Deep Dive

### CSV Parsing Flow

```typescript
// 1. Check for BOM (Byte Order Mark)
if (csvContent.charCodeAt(0) === 0xfeff) {
  warnings.push({ type: "bom_detected", ... });
  csvContent = csvContent.substring(1);
}

// 2. Check for curly quotes (global pattern)
const curlyQuotePattern = /[""'']/g;
if (csvContent.match(curlyQuotePattern)) {
  errors.push({ type: "curly_quotes", ... });
}

// 3. Check line endings
const hasCRLF = csvContent.includes("\r\n");
const hasCR = csvContent.includes("\r") && !hasCRLF;

// 4. Parse with PapaP parse
const result = Papa.parse(csvContent, {
  header: true,
  skipEmptyLines: true,
  transformHeader: (h) => h.trim(),
});

// 5. Validate headers
const missingHeaders = REQUIRED_HEADERS.filter(
  req => !headers.includes(req)
);

// 6. Validate each row
data.forEach((row, index) => {
  // Check empty required fields
  // Check handle length
  // Check SKU format
  // Check value spacing
});
```

### Error Severity Logic

**Errors (block import):**
- Curly quotes
- Missing required headers
- Empty required fields (Title, Handle)
- Handle too long (>255 chars)
- Parse errors
- CR line endings

**Warnings (import works, but not ideal):**
- CRLF line endings
- BOM detected
- SKU spacing
- Header spacing
- Value spacing

## Common Development Tasks

### Adding a New Error Type

1. **Add to validation logic** (`csv-parser.server.ts`):
```typescript
// Add detection logic
if (someCondition) {
  errors.push({
    line: lineNumber,
    type: "new_error_type",
    message: "Description",
    severity: "error",
  });
}
```

2. **Add fallback explanation** (`claude-ai.server.ts`):
```typescript
const explanations = {
  new_error_type: {
    errorType: "new_error_type",
    plainEnglish: "What this means...",
    whyItHappens: "Common causes...",
    howToFix: "Steps to fix...",
    impact: "What happens if...",
  },
  // ...
};
```

3. **Update error count** in north-star docs (error frequency %)

### Adding a New Route

1. Create file in `app/routes/`: `app.newpage.tsx`
2. Export loader (for GET):
```typescript
export async function loader({ request }) {
  await authenticate.admin(request);
  return json({ data: "..." });
}
```
3. Export component:
```typescript
export default function NewPage() {
  const data = useLoaderData<typeof loader>();
  return <Page title="...">...</Page>;
}
```
4. Navigate: `navigate("/app/newpage")`

### Database Schema Changes

1. Edit `prisma/schema.prisma`
2. Run: `npx prisma db push` (applies changes)
3. Run: `npx prisma generate` (updates TypeScript types)
4. Restart dev server to pick up new types

## Alignment with North-Star Vision

This implementation follows the north-star document (`../docs/planning/csv-import-helper-north-star.md`):

**✅ Implemented (Phases 1-3):**
- Pre-upload CSV validation (validates before import)
- Plain-English error messages (AI-powered explanations)
- Error detection for 8 categories (75% of all errors)
- Validation report with severity levels
- Educational explanations (why it happens, how to fix)

**🔄 In Progress (Phase 4):**
- Auto-fix engine (one-click corrections)

**📋 Planned (Phases 5-8):**
- Preview before import
- Batch validation
- Validation history
- API access
- Migration mode (WooCommerce/Magento)

**North-Star Metrics:**
- Target: 80% auto-fix success rate → Current: 0% (pending Phase 4)
- Target: 95% merchant understanding → Current: Likely met (plain-English)
- Target: <5 second validation → Current: ~2-3 seconds ✅

## Troubleshooting

### CSV Parser Issues

**Problem:** Parser fails on valid CSV
- Check for BOM (first character)
- Verify encoding is UTF-8
- Check for mixed line endings

**Problem:** Wrong row numbers in errors
- Remember: index is 0-based, +2 for header row
- Line 1 = header, Line 2 = first data row

### Claude API Issues

**Problem:** API key not working
- Verify in console.anthropic.com
- Check format: `sk-ant-...`
- Ensure balance > $0

**Problem:** Rate limits
- Currently using sonnet (cheaper)
- Could batch errors more aggressively
- Fallback always works

### Database Issues

**Problem:** Prisma client out of sync
```bash
npx prisma generate
```

**Problem:** Schema changes not applying
```bash
npx prisma db push --force-reset  # WARNING: deletes data
```

**Problem:** Database locked (SQLite)
- Close Prisma Studio
- Restart dev server

### Shopify Authentication

**Problem:** Session expired
- Re-install app in dev store
- Check SHOPIFY_APP_URL matches tunnel

**Problem:** HMAC validation failed
- Verify SHOPIFY_CLIENT_SECRET is correct
- Check Shopify app config matches `.env`

## Testing Strategy (Future)

### Unit Tests
- CSV parser validation logic
- AI explanation generation
- Error type detection

### Integration Tests
- Full upload → validate → display flow
- Database persistence
- Shopify API mocking

### E2E Tests
- Upload CSV file
- View validation results
- Apply auto-fixes
- Import to Shopify

## Resources

### Internal Documentation
- Market research: `../docs/planning/initial-research.md`
- North-star vision: `../docs/planning/csv-import-helper-north-star.md`
- Technical patterns: `../docs/planning/shopify-best-practices-2026.md`
- Project overview: `../CLAUDE.md`
- Development milestones: `docs/milestones/`
- Documentation index: `../docs/INDEX.md`

### External Resources
- Shopify App Remix: https://shopify.dev/docs/api/shopify-app-remix
- Polaris components: https://polaris.shopify.com
- Remix docs: https://remix.run/docs
- Anthropic API: https://docs.anthropic.com
- PapaP parse: https://www.papaparse.com

## Next Steps (Priority Order)

1. **Complete Phase 4: Auto-Fix Engine**
   - Implement `app/services/auto-fix.server.ts`
   - Add before/after diff UI
   - Download corrected CSV
   - Test with real merchant CSVs

2. **Build Phase 5: Preview & Import**
   - Create `app/routes/app.preview.$id.tsx`
   - Integrate Shopify GraphQL productCreate
   - Handle rate limits and errors
   - Progress tracking

3. **Add Phase 6: Validation History**
   - Create `app/routes/app.history.tsx`
   - Pagination for large lists
   - Export reports (PDF/HTML)

4. **Polish & Launch**
   - Add tests
   - Performance optimization
   - Shopify App Store submission
   - Marketing content

---

**Current Phase:** 3 of 8 (Error Display UI) ✅
**Next Milestone:** Auto-Fix Engine (Phase 4)
**Target Launch:** Month 1 (per north-star timeline)
