# Shopify App Development Best Practices (2026-01 API)

**Last Updated:** 2026-01-21
**API Version:** 2026-01
**Status:** Current (Non-Deprecated)

---

## Table of Contents

1. [Quick Reference Card](#quick-reference-card)
2. [API Version & Breaking Changes (2026-01)](#api-version--breaking-changes-2026-01)
3. [Authentication & Security](#authentication--security)
4. [GraphQL Admin API Best Practices](#graphql-admin-api-best-practices)
5. [Webhooks Architecture](#webhooks-architecture)
6. [Billing API Implementation](#billing-api-implementation)
7. [App Design & UX](#app-design--ux)
8. [Development Workflow](#development-workflow)
9. [Common Pitfalls & Solutions](#common-pitfalls--solutions)
10. [Resources & References](#resources--references)

---

## Quick Reference Card

| Category | Key Point | Action |
|----------|-----------|--------|
| **API Version** | 2026-01 is current | Use GraphQL, avoid REST for new apps |
| **Authentication** | HMAC validation required | Always validate on OAuth callbacks & webhooks |
| **Session Tokens** | 1-minute lifetime | Refresh via App Bridge for embedded apps |
| **Query Costs** | 75% reduction on connections | Use bulk operations for large datasets |
| **Webhooks** | 5-second response limit | Process asynchronously with message queues |
| **Rate Limits** | 2 requests/second | Implement exponential backoff |
| **Billing** | 14-day free trial | Recommended for app store approval |
| **Security** | Least-privilege scopes | Request only necessary permissions |
| **Performance** | Lighthouse within 10% | Use Polaris components |
| **Custom Apps** | Deprecated Jan 1, 2026 | Use Dev Dashboard instead |

---

## API Version & Breaking Changes (2026-01)

### Current API Version

**Latest:** 2026-01 (January 2026)
**Release Schedule:** Quarterly (January, April, July, October)
**Support Window:** 12 months minimum per version

### Major 2026 Changes

#### 1. Legacy Custom Apps Deprecated (Effective Jan 1, 2026)

**What Changed:**
- Cannot create new legacy custom apps
- Must use Dev Dashboard for all new apps
- Existing custom apps continue working (grandfathered)

**Action Required:**
```bash
# Old approach (deprecated)
Create app via Shopify Admin → Apps → Manage private apps

# New approach (required)
Create app via Partner Dashboard → Apps → Create app
```

**Benefits:**
- Better authentication (client credentials grant)
- Audit trails and role-based access
- Centralized app management with logs and metrics

#### 2. Expiring Access Tokens (Mandatory)

**What Changed:**
- All access tokens now expire
- OAuth 2.0-compliant token refresh required
- Programmatic exchange for existing non-expiring tokens

**Implementation:**
```javascript
// Store refresh token when obtaining access token
const tokenResponse = await fetch(`https://${shop}/admin/oauth/access_token`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    client_id: API_KEY,
    client_secret: API_SECRET,
    code: authCode
  })
});

const { access_token, refresh_token, expires_in } = await tokenResponse.json();

// Refresh token before expiration
const refreshResponse = await fetch(`https://${shop}/admin/oauth/access_token`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    client_id: API_KEY,
    client_secret: API_SECRET,
    grant_type: 'refresh_token',
    refresh_token: refresh_token
  })
});
```

#### 3. Shopify Functions Replace Scripts (June 2026 Deadline)

**What Changed:**
- Scripts API deprecated
- Shopify Functions provide faster execution
- Increased parity for safer migration

**Migration Path:**
- Audit existing Scripts usage
- Rewrite using Shopify Functions API
- Test thoroughly in development store
- Deploy before June 2026 deadline

#### 4. GraphQL Mandatory for New Apps (Since April 2025)

**What Changed:**
- REST Admin API is legacy
- New apps must use GraphQL Admin API
- 75% cost reduction on connections (2026-01)

**Why GraphQL:**
- Request only needed fields (no over-fetching)
- Single query for complex data
- Better performance and lower costs
- Future-proof (active development)

### API Versioning Best Practices

| Practice | Description |
|----------|-------------|
| **Pin Versions** | Always specify API version in requests |
| **Monitor Deprecations** | Check [changelog](https://shopify.dev/changelog) monthly |
| **Test Early** | Test new versions in dev stores before release |
| **Update Quarterly** | Stay within 2 versions of latest |
| **Read Release Notes** | Review breaking changes before upgrading |

---

## Authentication & Security

### OAuth 2.0 Implementation

#### Authorization Code Grant Flow (Non-Embedded Apps)

**Step 1: Redirect to OAuth Page**
```javascript
const scopes = 'read_products,write_orders';
const redirectUri = 'https://yourapp.com/auth/callback';
const nonce = generateRandomNonce(); // Store in session

const installUrl = `https://${shop}/admin/oauth/authorize?` +
  `client_id=${API_KEY}&` +
  `scope=${scopes}&` +
  `redirect_uri=${redirectUri}&` +
  `state=${nonce}`;

res.redirect(installUrl);
```

**Step 2: Validate Callback**
```javascript
// In callback handler
const { code, hmac, shop, state, ...params } = req.query;

// 1. Verify nonce matches
if (state !== storedNonce) {
  throw new Error('Invalid nonce');
}

// 2. Validate HMAC
if (!verifyHmac(req.query, API_SECRET)) {
  throw new Error('Invalid HMAC');
}

// 3. Validate shop parameter
if (!isValidShop(shop)) {
  throw new Error('Invalid shop');
}

// 4. Exchange code for token
const tokenResponse = await fetch(`https://${shop}/admin/oauth/access_token`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    client_id: API_KEY,
    client_secret: API_SECRET,
    code: code
  })
});

const { access_token, scope } = await tokenResponse.json();
```

#### Token Exchange (Embedded Apps - Recommended)

**For embedded apps using App Bridge:**
```javascript
import createApp from '@shopify/app-bridge';
import { getSessionToken } from '@shopify/app-bridge/utilities';

const app = createApp({
  apiKey: API_KEY,
  host: host, // From URL parameter
});

// Get session token (expires in 1 minute)
const sessionToken = await getSessionToken(app);

// Send to backend for validation
const response = await fetch('/api/products', {
  headers: {
    'Authorization': `Bearer ${sessionToken}`
  }
});
```

**Backend validation:**
```javascript
const jwt = require('jsonwebtoken');

function validateSessionToken(token) {
  try {
    const payload = jwt.verify(token, API_SECRET, {
      algorithms: ['HS256']
    });

    // Verify shop domain
    const shop = payload.dest.replace('https://', '');
    if (!isValidShop(shop)) {
      throw new Error('Invalid shop');
    }

    return payload;
  } catch (error) {
    throw new Error('Invalid session token');
  }
}
```

### HMAC Validation

**Critical Security Check - NEVER SKIP**

```javascript
const crypto = require('crypto');

function verifyHmac(query, secret) {
  const { hmac, ...params } = query;

  // 1. Remove HMAC and signature from params
  delete params.signature;

  // 2. Sort parameters alphabetically
  const sortedParams = Object.keys(params)
    .sort()
    .map(key => `${key}=${params[key]}`)
    .join('&');

  // 3. Generate hash
  const hash = crypto
    .createHmac('sha256', secret)
    .update(sortedParams)
    .digest('hex');

  // 4. Timing-safe comparison (prevents timing attacks)
  return crypto.timingSafeEqual(
    Buffer.from(hash),
    Buffer.from(hmac)
  );
}

function isValidShop(shop) {
  // Must end with .myshopify.com
  const shopRegex = /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/;
  return shopRegex.test(shop);
}
```

### Session Tokens (Embedded Apps)

**Key Characteristics:**
- Lifetime: 1 minute
- Signed with API secret
- Contains shop domain and user info
- Must be refreshed frequently

**Best Practices:**
| Practice | Reason |
|----------|--------|
| **Refresh on every API call** | Tokens expire in 60 seconds |
| **Never store tokens** | Short lifetime makes storage useless |
| **Use App Bridge utility** | Handles automatic refresh |
| **Validate on backend** | Verify signature with API secret |
| **Check exp claim** | Ensure token hasn't expired |

### Security Checklist

- [ ] **HMAC validation** on all OAuth callbacks
- [ ] **HMAC validation** on all webhook requests
- [ ] **Shop parameter validation** (must end with .myshopify.com)
- [ ] **Timing-safe comparison** for HMAC verification
- [ ] **Session tokens** for embedded apps (not cookies)
- [ ] **Least-privilege scopes** (request only necessary permissions)
- [ ] **Secure token storage** (encrypted database, not plaintext)
- [ ] **Never expose tokens** in client-side code, URLs, or logs
- [ ] **HTTPS only** for all API requests
- [ ] **Offline tokens** for long-term API access (when user is offline)

### Common Security Mistakes

| Mistake | Impact | Solution |
|---------|--------|----------|
| Skipping HMAC validation | Unauthorized app installations | Always validate HMAC |
| Using cookies for embedded apps | Fails in modern browsers | Use session tokens instead |
| Exposing API secret in frontend | Complete security compromise | Never include in client code |
| Not validating shop parameter | Malicious redirect attacks | Regex validation required |
| Using non-timing-safe comparison | Timing attack vulnerability | Use crypto.timingSafeEqual |
| Requesting unnecessary scopes | Merchant distrust | Minimal scopes principle |

---

## GraphQL Admin API Best Practices

### Query Cost Management

**How Query Costs Work:**
- Each field has a cost (typically 1-3 points)
- Connections have variable costs based on `first`/`last` parameter
- Total query cost = sum of all field costs
- Cost limit: 1000 points per query (2000 points available in bucket)
- Bucket refills at 50 points/second

**2026-01 Improvement:**
- 75% cost reduction on connections
- Doubled rate limits
- Better throughput than REST

**Monitoring Costs:**
```graphql
# Add this header to see cost breakdown
Shopify-GraphQL-Cost-Debug: 1
```

**Response headers:**
```
X-Shopify-Shop-Api-Call-Limit: 120/1000
```

### Performance Optimization

#### 1. Use Bulk Operations for Large Datasets

**Don't do this (expensive, slow):**
```graphql
query {
  products(first: 250) {
    edges {
      node {
        id
        title
      }
    }
  }
}
```

**Do this instead (bulk operation):**
```graphql
mutation {
  bulkOperationRunQuery(
    query: """
    {
      products {
        edges {
          node {
            id
            title
          }
        }
      }
    }
    """
  ) {
    bulkOperation {
      id
      status
    }
    userErrors {
      field
      message
    }
  }
}
```

**Poll for completion:**
```graphql
query {
  currentBulkOperation {
    id
    status
    errorCode
    createdAt
    completedAt
    objectCount
    fileSize
    url  # Download JSONL file when status = COMPLETED
  }
}
```

**Benefits:**
- No cost limits
- No rate limits
- Process millions of records
- Results in JSONL format

#### 2. Request Only Needed Fields

**Bad (over-fetching):**
```graphql
query {
  product(id: "gid://shopify/Product/123") {
    id
    title
    description
    vendor
    productType
    tags
    variants(first: 100) {
      edges {
        node {
          id
          title
          price
          sku
          barcode
          weight
          weightUnit
          inventoryQuantity
        }
      }
    }
  }
}
```

**Good (minimal fields):**
```graphql
query {
  product(id: "gid://shopify/Product/123") {
    id
    title
    variants(first: 10) {
      edges {
        node {
          id
          price
        }
      }
    }
  }
}
```

#### 3. Use Connection Pagination Wisely

**Optimize `first` parameter:**
```graphql
# Costs less in 2026-01 (75% reduction)
query {
  products(first: 50) {
    edges {
      node {
        id
        title
      }
      cursor
    }
    pageInfo {
      hasNextPage
      endCursor
    }
  }
}

# Next page
query {
  products(first: 50, after: "eyJsYXN0X2lkIjo...") {
    # ...
  }
}
```

**Best Practices:**
| Practice | Recommendation |
|----------|----------------|
| **Page size** | 50-100 items (balance between requests and cost) |
| **Cursor-based** | Always use cursors, never offset pagination |
| **hasNextPage** | Check before fetching next page |
| **Field selection** | Request minimal fields needed |

### Error Handling & Rate Limiting

#### Rate Limit Detection

**Check throttle status:**
```graphql
query {
  shop {
    name
  }
}
```

**Response includes:**
```json
{
  "extensions": {
    "cost": {
      "requestedQueryCost": 2,
      "actualQueryCost": 2,
      "throttleStatus": {
        "maximumAvailable": 2000,
        "currentlyAvailable": 1880,
        "restoreRate": 50
      }
    }
  }
}
```

**Calculate wait time:**
```javascript
function shouldThrottle(throttleStatus) {
  const { currentlyAvailable, restoreRate } = throttleStatus;

  if (currentlyAvailable < 100) {
    // Wait for bucket to refill
    const waitTimeMs = ((100 - currentlyAvailable) / restoreRate) * 1000;
    return waitTimeMs;
  }

  return 0;
}
```

#### Retry Logic with Exponential Backoff

```javascript
async function queryWithRetry(query, variables, maxRetries = 3) {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const response = await shopifyGraphQL(query, variables);

      // Check for user errors (client mistakes)
      if (response.data?.userErrors?.length > 0) {
        throw new Error(`User error: ${response.data.userErrors[0].message}`);
      }

      return response.data;

    } catch (error) {
      // Check if rate limited
      if (error.message.includes('Throttled')) {
        const waitTime = Math.pow(2, attempt) * 1000; // 1s, 2s, 4s
        await sleep(waitTime);
        continue;
      }

      throw error;
    }
  }

  throw new Error('Max retries exceeded');
}
```

### GraphQL Code Examples

#### Create Product

```graphql
mutation productCreate($input: ProductInput!) {
  productCreate(input: $input) {
    product {
      id
      title
      handle
    }
    userErrors {
      field
      message
    }
  }
}
```

**Variables:**
```json
{
  "input": {
    "title": "New Product",
    "productType": "Physical",
    "vendor": "Your Brand",
    "variants": [
      {
        "price": "29.99",
        "sku": "PRODUCT-001"
      }
    ]
  }
}
```

#### Update Inventory

```graphql
mutation inventoryAdjustQuantities($input: InventoryAdjustQuantitiesInput!) {
  inventoryAdjustQuantities(input: $input) {
    inventoryAdjustmentGroup {
      id
      reason
      changes {
        name
        delta
      }
    }
    userErrors {
      field
      message
    }
  }
}
```

---

## Webhooks Architecture

### Webhook Configuration

#### Creating Webhook Subscriptions (GraphQL)

**Recommended approach (2026-01):**
```graphql
mutation webhookSubscriptionCreate($topic: WebhookSubscriptionTopic!, $webhookSubscription: WebhookSubscriptionInput!) {
  webhookSubscriptionCreate(topic: $topic, webhookSubscription: $webhookSubscription) {
    webhookSubscription {
      id
      topic
      endpoint {
        __typename
        ... on WebhookHttpEndpoint {
          callbackUrl
        }
      }
    }
    userErrors {
      field
      message
    }
  }
}
```

**Variables:**
```json
{
  "topic": "PRODUCTS_UPDATE",
  "webhookSubscription": {
    "callbackUrl": "https://yourapp.com/webhooks/products/update",
    "format": "JSON",
    "includeFields": ["id", "title", "updatedAt"]
  }
}
```

**New in 2026-01: Selective Payload Fields**
- Reduce payload size by 60-80%
- Faster processing
- Lower bandwidth costs

#### Webhook Topics Reference

| Topic | Use Case | Frequency |
|-------|----------|-----------|
| `ORDERS_CREATE` | New order notifications | High |
| `ORDERS_UPDATED` | Order status changes | High |
| `PRODUCTS_UPDATE` | Product inventory/price changes | Medium |
| `APP_SUBSCRIPTIONS_UPDATE` | Billing status changes | Low |
| `APP_SUBSCRIPTIONS_APPROACHING_CAPPED_AMOUNT` | Usage limit warnings | Low |
| `CUSTOMERS_CREATE` | New customer signups | Medium |
| `INVENTORY_LEVELS_UPDATE` | Stock changes | High |

### Webhook Processing Best Practices

#### Critical Requirements

| Requirement | Value | Consequence of Violation |
|-------------|-------|-------------------------|
| **Response time** | < 5 seconds | Webhook marked as failed |
| **Success status** | 200 OK | Retries triggered |
| **Rate limit** | 2 requests/second per topic | Throttling applied |
| **Retry attempts** | ~8 over ~4 hours | Subscription disabled |

#### Architecture Pattern: Async Processing

**Don't do this (blocks response):**
```javascript
app.post('/webhooks/orders/create', async (req, res) => {
  // Verify HMAC
  if (!verifyWebhookHmac(req)) {
    return res.status(401).send('Unauthorized');
  }

  const order = req.body;

  // BAD: Synchronous processing (may exceed 5 seconds)
  await processOrder(order);
  await updateInventory(order);
  await sendConfirmationEmail(order);

  res.status(200).send('OK');
});
```

**Do this instead (immediate response):**
```javascript
app.post('/webhooks/orders/create', async (req, res) => {
  // 1. Verify HMAC immediately
  if (!verifyWebhookHmac(req)) {
    return res.status(401).send('Unauthorized');
  }

  const webhookId = req.headers['x-shopify-webhook-id'];
  const order = req.body;

  // 2. Check for duplicate (idempotency)
  const isDuplicate = await checkWebhookId(webhookId);
  if (isDuplicate) {
    return res.status(200).send('Already processed');
  }

  // 3. Queue for async processing (< 100ms)
  await queue.add('process-order', {
    webhookId,
    order,
    receivedAt: new Date()
  });

  // 4. Respond immediately (< 1 second total)
  res.status(200).send('OK');
});

// Worker process (runs separately)
queue.process('process-order', async (job) => {
  const { order, webhookId } = job.data;

  try {
    await processOrder(order);
    await updateInventory(order);
    await sendConfirmationEmail(order);

    await markWebhookProcessed(webhookId);
  } catch (error) {
    // Handle errors, implement retries
    console.error('Webhook processing failed:', error);
    throw error; // Retry via queue
  }
});
```

**Message Queue Options:**
- BullMQ (Redis-based, recommended)
- AWS SQS
- Google Cloud Pub/Sub
- RabbitMQ

#### HMAC Verification for Webhooks

```javascript
const crypto = require('crypto');

function verifyWebhookHmac(req) {
  const hmac = req.headers['x-shopify-hmac-sha256'];
  const body = req.rawBody; // Important: use raw body, not parsed JSON

  const hash = crypto
    .createHmac('sha256', API_SECRET)
    .update(body, 'utf8')
    .digest('base64');

  return crypto.timingSafeEqual(
    Buffer.from(hash),
    Buffer.from(hmac)
  );
}

// Express middleware for raw body
app.use('/webhooks', express.raw({ type: 'application/json' }), (req, res, next) => {
  req.rawBody = req.body.toString('utf8');
  req.body = JSON.parse(req.rawBody);
  next();
});
```

#### Deduplication Strategy

**Problem:** Shopify can send duplicate webhooks

**Solution:** Track webhook IDs
```javascript
// Redis-based deduplication (TTL: 48 hours)
async function checkWebhookId(webhookId) {
  const key = `webhook:${webhookId}`;
  const exists = await redis.exists(key);

  if (exists) {
    return true; // Duplicate
  }

  await redis.set(key, '1', 'EX', 172800); // 48 hours TTL
  return false;
}
```

#### Reconciliation Jobs

**Why needed:** Webhooks aren't guaranteed delivery

**Implementation:**
```javascript
// Run daily reconciliation job
cron.schedule('0 2 * * *', async () => {
  const yesterday = new Date(Date.now() - 86400000);

  // Fetch orders from Shopify API
  const shopifyOrders = await fetchOrdersSince(yesterday);

  // Fetch orders from your database
  const dbOrders = await fetchDbOrdersSince(yesterday);

  // Find missing orders
  const missingOrders = shopifyOrders.filter(
    so => !dbOrders.find(dbo => dbo.id === so.id)
  );

  // Process missing orders
  for (const order of missingOrders) {
    await processOrder(order);
  }
});
```

### Webhook Monitoring

**Key Metrics:**
- Delivery success rate (target: > 99%)
- End-to-end latency (p50, p95, p99)
- Queue depth during spikes
- Processing error rate
- Time-to-drain queue

**Alert Triggers:**
- Response time > 4 seconds
- Success rate < 95%
- Queue depth > 1000 messages
- Processing failures > 5%

---

## Billing API Implementation

### Subscription Models

#### Recommended Approach

**14-day free trial** (increases conversion by 30-40%)
```graphql
mutation appSubscriptionCreate($name: String!, $lineItems: [AppSubscriptionLineItemInput!]!, $trialDays: Int, $returnUrl: URL!) {
  appSubscriptionCreate(
    name: $name
    lineItems: $lineItems
    trialDays: $trialDays
    returnUrl: $returnUrl
  ) {
    appSubscription {
      id
      name
      status
      trialDays
    }
    confirmationUrl
    userErrors {
      field
      message
    }
  }
}
```

**Variables:**
```json
{
  "name": "Premium Plan",
  "trialDays": 14,
  "returnUrl": "https://yourapp.com/billing/callback",
  "lineItems": [
    {
      "plan": {
        "appRecurringPricingDetails": {
          "price": {
            "amount": 29.99,
            "currencyCode": "USD"
          },
          "interval": "EVERY_30_DAYS"
        }
      }
    }
  ]
}
```

#### Usage-Based Pricing

**Capped amount with webhook alerts:**
```graphql
mutation appSubscriptionCreate($name: String!, $lineItems: [AppSubscriptionLineItemInput!]!, $returnUrl: URL!) {
  appSubscriptionCreate(
    name: $name
    lineItems: $lineItems
    returnUrl: $returnUrl
  ) {
    appSubscription {
      id
    }
    confirmationUrl
    userErrors {
      field
      message
    }
  }
}
```

**Variables (usage-based):**
```json
{
  "name": "Usage Plan",
  "returnUrl": "https://yourapp.com/billing/callback",
  "lineItems": [
    {
      "plan": {
        "appUsagePricingDetails": {
          "cappedAmount": {
            "amount": 100,
            "currencyCode": "USD"
          },
          "terms": "1 credit per API call"
        }
      }
    }
  ]
}
```

**Create usage charge:**
```graphql
mutation appUsageRecordCreate($subscriptionLineItemId: ID!, $price: MoneyInput!, $description: String!) {
  appUsageRecordCreate(
    subscriptionLineItemId: $subscriptionLineItemId
    price: $price
    description: $description
  ) {
    appUsageRecord {
      id
      price {
        amount
      }
    }
    userErrors {
      field
      message
    }
  }
}
```

### Billing Mutations (2026-01 Updates)

#### Idempotency Keys (Mandatory April 2026)

**Prevent duplicate charges:**
```graphql
mutation refundCreate($input: RefundInput!) {
  refundCreate(input: $input) {
    refund {
      id
      totalRefundedSet {
        shopMoney {
          amount
        }
      }
    }
    userErrors {
      field
      message
    }
  }
}
```

**Variables with idempotency:**
```json
{
  "input": {
    "orderId": "gid://shopify/Order/123",
    "refundLineItems": [...],
    "idempotencyKey": "refund-order-123-20260121"
  }
}
```

### Billing Webhooks

**Subscribe to billing events:**
```graphql
mutation {
  webhookSubscriptionCreate(
    topic: APP_SUBSCRIPTIONS_UPDATE
    webhookSubscription: {
      callbackUrl: "https://yourapp.com/webhooks/billing/update"
      format: JSON
    }
  ) {
    webhookSubscription {
      id
    }
  }
}
```

**Webhook payload example:**
```json
{
  "app_subscription": {
    "id": 123456,
    "name": "Premium Plan",
    "status": "ACTIVE",
    "created_at": "2026-01-15T10:00:00Z",
    "current_period_end": "2026-02-15T10:00:00Z"
  }
}
```

**Status values:**
- `PENDING` - Awaiting merchant approval
- `ACTIVE` - Subscription active
- `CANCELLED` - Merchant cancelled
- `FROZEN` - Payment failed
- `EXPIRED` - Trial ended without activation

**Handle subscription updates:**
```javascript
app.post('/webhooks/billing/update', async (req, res) => {
  if (!verifyWebhookHmac(req)) {
    return res.status(401).send('Unauthorized');
  }

  const { app_subscription } = req.body;

  // Update subscription status in database
  await updateSubscriptionStatus(app_subscription.id, app_subscription.status);

  // Revoke access if cancelled or frozen
  if (['CANCELLED', 'FROZEN'].includes(app_subscription.status)) {
    await revokeAppAccess(app_subscription.shop_id);
  }

  res.status(200).send('OK');
});
```

### Billing Best Practices

| Practice | Recommendation |
|----------|----------------|
| **Free trial** | 14 days (optimal conversion) |
| **Plan upgrades** | Allow without reinstalling app |
| **Plan downgrades** | Prorated credits automatically applied |
| **Usage alerts** | Warn at 75% and 90% of capped amount |
| **Billing UI** | Clear pricing, usage dashboard, upgrade prompts |
| **Webhook handling** | Update access permissions based on status |
| **Idempotency** | Use unique keys for all charge mutations |
| **Transparency** | Show current usage and next billing date |

### Proration Handling

**Shopify handles proration automatically:**
- Upgrade to higher-priced plan → Prorated credit for unused time
- Downgrade to lower-priced plan → Prorated charge applied
- Mid-cycle changes → Adjusted on next billing date

**Don't implement custom proration** - let Shopify handle it

---

## App Design & UX

### Polaris Design System

**Why Polaris:**
- Consistent with Shopify admin
- Accessible by default (WCAG 2.1 AA)
- Responsive and mobile-friendly
- Evolves with Shopify platform

**Installation:**
```bash
npm install @shopify/polaris @shopify/app-bridge-react
```

**Basic usage:**
```jsx
import { Page, Card, Button, Layout } from '@shopify/polaris';

function ProductsPage() {
  return (
    <Page title="Products">
      <Layout>
        <Layout.Section>
          <Card title="Product Management">
            <Card.Section>
              <p>Manage your products here.</p>
              <Button primary>Add Product</Button>
            </Card.Section>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
```

**Key Components:**
| Component | Use Case |
|-----------|----------|
| `Page` | Top-level container with title and actions |
| `Card` | Grouped content sections |
| `Layout` | Responsive grid system |
| `DataTable` | Tabular data display |
| `ResourceList` | Lists with actions |
| `Form` | Form layouts with validation |
| `Banner` | Important messages and alerts |
| `Modal` | Overlays for focused tasks |

### Performance Standards

**Lighthouse Score Requirements:**
- Target: Within 10% of Shopify baseline
- Performance: > 80
- Accessibility: > 90
- Best Practices: > 90
- SEO: > 90

**Optimization Techniques:**
1. **Code splitting** - Load only needed JavaScript
2. **Lazy loading** - Defer non-critical resources
3. **Image optimization** - WebP format, responsive images
4. **CDN usage** - Serve static assets from CDN
5. **Caching** - Aggressive cache headers for static assets

**Monitoring:**
```bash
# Run Lighthouse audit
npm install -g lighthouse
lighthouse https://yourapp.com --view
```

### Required Pages & Compliance

#### Privacy Policy (Mandatory)

**Must include:**
- Data collection practices
- How data is used
- Data retention period
- Third-party sharing
- Merchant rights (access, deletion)
- Contact information

**Template:** [Shopify privacy policy generator](https://www.shopify.com/tools/policy-generator/privacy-policy)

#### GDPR Compliance Webhooks

**Required webhook handlers:**
```graphql
# Register GDPR webhooks
mutation {
  webhookSubscriptionCreate(topic: CUSTOMERS_DATA_REQUEST, ...) { ... }
  webhookSubscriptionCreate(topic: CUSTOMERS_REDACT, ...) { ... }
  webhookSubscriptionCreate(topic: SHOP_REDACT, ...) { ... }
}
```

**Handler implementations:**
```javascript
// CUSTOMERS_DATA_REQUEST - Provide customer data
app.post('/webhooks/gdpr/data-request', async (req, res) => {
  const { customer, shop_domain } = req.body;

  // Gather all customer data
  const customerData = await getCustomerData(customer.id, shop_domain);

  // Send to merchant/customer
  await sendCustomerData(customerData);

  res.status(200).send('OK');
});

// CUSTOMERS_REDACT - Delete customer data
app.post('/webhooks/gdpr/customers-redact', async (req, res) => {
  const { customer, shop_domain } = req.body;

  // Delete customer data (within 30 days)
  await deleteCustomerData(customer.id, shop_domain);

  res.status(200).send('OK');
});

// SHOP_REDACT - Delete shop data (after uninstall)
app.post('/webhooks/gdpr/shop-redact', async (req, res) => {
  const { shop_domain } = req.body;

  // Delete all shop data (within 48 hours)
  await deleteShopData(shop_domain);

  res.status(200).send('OK');
});
```

#### Support Documentation

**Recommended pages:**
- Getting Started guide
- Feature documentation
- FAQ
- Troubleshooting
- Contact support
- Changelog

---

## Development Workflow

### Shopify CLI (3.63.0+)

**Installation:**
```bash
npm install -g @shopify/cli @shopify/app
```

**Create new app:**
```bash
npm init @shopify/app@latest
cd my-app
npm install
```

**Start local development:**
```bash
npm run dev
```

**Features:**
- Local HTTPS tunnel (automatic)
- Hot reload on code changes
- GraphQL Explorer
- App configuration management

### App Configuration (`shopify.app.toml`)

**Example configuration:**
```toml
# Basic app info
name = "My Shopify App"
client_id = "your-client-id"
application_url = "https://yourapp.com"
embedded = true

[access_scopes]
scopes = "read_products,write_orders,read_customers"

[auth]
redirect_urls = [
  "https://yourapp.com/auth/callback",
  "https://yourapp.com/auth/shopify/callback"
]

[webhooks]
api_version = "2026-01"

[[webhooks.subscriptions]]
topics = ["products/update"]
uri = "/webhooks/products/update"

[[webhooks.subscriptions]]
topics = ["orders/create"]
uri = "/webhooks/orders/create"

[pos]
embedded = false
```

### Development Store Setup

**Create development store:**
1. Go to Partner Dashboard
2. Navigate to Stores → Add store
3. Choose "Development store"
4. Select purpose (Test app, Theme development, etc.)

**Development store features:**
- Free for development/testing
- Access to all Shopify features
- Test app installations
- Cannot process real transactions
- Expires after 90 days of inactivity

**Best practices:**
| Practice | Recommendation |
|----------|----------------|
| **Separate stores** | One per app in development |
| **Realistic data** | Use mock products/orders that match production |
| **Version testing** | Test with multiple API versions |
| **Webhook testing** | Use tunneling for local webhook delivery |

### Local Development with Tunneling

**Shopify CLI automatic tunneling:**
```bash
npm run dev
# Automatically creates tunnel like: https://abc123.ngrok.io
```

**Manual ngrok setup:**
```bash
ngrok http 3000
# Use forwarding URL in app configuration
```

**Environment variables:**
```bash
# .env
SHOPIFY_API_KEY=your-api-key
SHOPIFY_API_SECRET=your-api-secret
SHOPIFY_SCOPES=read_products,write_orders
HOST=https://abc123.ngrok.io
```

---

## Common Pitfalls & Solutions

### 1. Token Expiration Handling

**Problem:** Access tokens expire, causing API failures

**Solution:**
```javascript
async function makeShopifyRequest(shop, endpoint) {
  let token = await getStoredToken(shop);

  try {
    return await fetch(`https://${shop}/admin/api/2026-01/${endpoint}`, {
      headers: { 'X-Shopify-Access-Token': token }
    });
  } catch (error) {
    if (error.message.includes('Unauthorized')) {
      // Token expired, refresh it
      token = await refreshAccessToken(shop);
      await storeToken(shop, token);

      // Retry request
      return await fetch(`https://${shop}/admin/api/2026-01/${endpoint}`, {
        headers: { 'X-Shopify-Access-Token': token }
      });
    }
    throw error;
  }
}
```

### 2. Webhook Deduplication Failures

**Problem:** Processing same webhook multiple times

**Solution:**
```javascript
// Use webhook ID + timestamp for uniqueness
async function processWebhook(webhookId, topic, payload) {
  const uniqueKey = `${topic}:${webhookId}`;

  // Atomic check-and-set with Redis
  const wasSet = await redis.set(uniqueKey, '1', 'NX', 'EX', 172800);

  if (!wasSet) {
    console.log('Duplicate webhook, skipping');
    return;
  }

  // Process webhook
  await handleWebhookPayload(topic, payload);
}
```

### 3. Query Cost Overruns

**Problem:** GraphQL queries exceed cost limit

**Solution:**
```javascript
// Monitor and adjust query complexity
async function fetchProducts(shop, pageSize = 50) {
  const throttleStatus = await checkThrottleStatus(shop);

  if (throttleStatus.currentlyAvailable < 100) {
    // Reduce page size to lower cost
    pageSize = 25;
  }

  const query = `
    query ($first: Int!) {
      products(first: $first) {
        edges {
          node {
            id
            title
          }
        }
      }
    }
  `;

  return await graphql(shop, query, { first: pageSize });
}
```

### 4. Scope Permission Errors

**Problem:** Missing required scopes after installation

**Solution:**
```javascript
// Verify scopes before making API calls
function verifyScopes(grantedScopes, requiredScopes) {
  const granted = grantedScopes.split(',');
  const required = requiredScopes.split(',');

  const missing = required.filter(scope => !granted.includes(scope));

  if (missing.length > 0) {
    throw new Error(`Missing scopes: ${missing.join(', ')}`);
  }
}

// Request scope upgrade if needed
function requestScopeUpgrade(shop, newScopes) {
  const upgradeUrl = `https://${shop}/admin/oauth/authorize?` +
    `client_id=${API_KEY}&` +
    `scope=${newScopes}&` +
    `redirect_uri=${REDIRECT_URI}`;

  return upgradeUrl;
}
```

### 5. HMAC Validation Edge Cases

**Problem:** HMAC validation fails intermittently

**Common causes & solutions:**

| Issue | Solution |
|-------|----------|
| **Parameter sorting** | Sort alphabetically as strings, not numerically |
| **Array parameters** | Convert arrays to comma-separated strings |
| **Encoding** | Use UTF-8 encoding consistently |
| **Timing attacks** | Always use timing-safe comparison |
| **Signature parameter** | Remove both `hmac` and `signature` params |

**Robust implementation:**
```javascript
function verifyHmac(query, secret) {
  const { hmac, signature, ...params } = query;

  // Handle array parameters
  const normalizedParams = Object.entries(params).reduce((acc, [key, value]) => {
    acc[key] = Array.isArray(value) ? value.join(',') : value;
    return acc;
  }, {});

  // Sort alphabetically
  const sortedParams = Object.keys(normalizedParams)
    .sort()
    .map(key => `${key}=${normalizedParams[key]}`)
    .join('&');

  const hash = crypto
    .createHmac('sha256', secret)
    .update(sortedParams, 'utf8')
    .digest('hex');

  // Timing-safe comparison
  try {
    return crypto.timingSafeEqual(
      Buffer.from(hash, 'utf8'),
      Buffer.from(hmac, 'utf8')
    );
  } catch {
    return false;
  }
}
```

---

## Resources & References

### Official Shopify Documentation

- [Shopify.dev Home](https://shopify.dev/docs) - Main documentation portal
- [GraphQL Admin API Reference](https://shopify.dev/docs/api/admin-graphql/latest) - Complete API reference
- [API Changelog](https://shopify.dev/changelog) - Latest API updates
- [Authentication & Authorization](https://shopify.dev/docs/apps/build/authentication-authorization) - OAuth implementation
- [Webhooks Best Practices](https://shopify.dev/docs/apps/build/webhooks/best-practices) - Webhook guidelines
- [Billing API](https://shopify.dev/docs/apps/launch/billing) - Subscription & billing
- [Polaris Design System](https://polaris.shopify.com) - UI components
- [App Store Requirements](https://shopify.dev/docs/apps/launch/shopify-app-store/best-practices) - Approval guidelines

### API Versioning

- **Current Version:** 2026-01
- **Release Schedule:** Quarterly (Jan, Apr, Jul, Oct)
- **Support Window:** Minimum 12 months
- **Deprecation Process:** 6-month advance notice

**Version Schedule:**
| Version | Release Date | Support Until |
|---------|--------------|---------------|
| 2026-01 | Jan 1, 2026 | Jan 1, 2027 (min) |
| 2025-10 | Oct 1, 2025 | Oct 1, 2026 (min) |
| 2025-07 | Jul 1, 2025 | Jul 1, 2026 (min) |

### Partner Program

- [Partner Dashboard](https://partners.shopify.com) - App management
- [Partner Blog](https://www.shopify.com/partners/blog) - Updates and guides
- [Community Forums](https://community.shopify.com) - Developer community
- [Partner Academy](https://www.shopifyacademy.com) - Training courses

### Development Tools

- [Shopify CLI](https://shopify.dev/docs/api/shopify-cli) - Command-line tools
- [GraphiQL Explorer](https://shopify.dev/docs/apps/tools/graphiql-admin-api) - GraphQL testing
- [Polaris Playground](https://polaris.shopify.com/playground) - Component testing
- [App Bridge](https://shopify.dev/docs/api/app-bridge) - Embedded app integration

### Third-Party Resources

- [Hookdeck](https://hookdeck.com/webhooks/platforms/shopify-webhooks-best-practices-revised-and-extended) - Webhook management
- [Gadget.dev](https://docs.gadget.dev/guides/plugins/shopify) - Shopify development framework
- [BullMQ](https://docs.bullmq.io) - Queue management for webhooks

---

## Changelog

**2026-01-21** - Initial creation
- Comprehensive best practices for 2026-01 API
- Authentication, GraphQL, webhooks, billing sections
- Code examples and common pitfalls
- Based on official Shopify documentation

---

**Document Status:** Current (2026-01 API)
**Next Review:** 2026-04-01 (after 2026-04 API release)
