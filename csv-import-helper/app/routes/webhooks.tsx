import type { ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import db from "../db.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { topic, shop, session, admin, payload } = await authenticate.webhook(request);

  if (!admin && topic !== "SHOP_REDACT") {
    // The admin context isn't returned if the webhook fired after a shop was uninstalled.
    // Return 200 to acknowledge receipt
    return new Response(null, { status: 200 });
  }

  switch (topic) {
    case "APP_UNINSTALLED":
      if (session) {
        await db.session.deleteMany({ where: { shop } });
      }
      break;

    // GDPR mandatory webhooks - must return 200 OK
    // See: https://shopify.dev/docs/apps/build/privacy-law-compliance
    case "CUSTOMERS_DATA_REQUEST":
      // Customers can request their data from a store owner.
      // If your app stores customer data, you should return it here.
      // For now, this app doesn't store personal customer data.
      console.log(`Customer data request for shop: ${shop}`);
      break;

    case "CUSTOMERS_REDACT":
      // When a store owner requests deletion of customer data.
      // Delete any customer-related data your app has stored.
      // This app doesn't store personal customer data.
      console.log(`Customer redact request for shop: ${shop}`);
      break;

    case "SHOP_REDACT":
      // When a shop owner uninstalls your app, Shopify sends this 48 hours later.
      // Delete all shop data from your database.
      console.log(`Shop redact request for shop: ${shop}`);
      // Clean up any remaining validation data for this shop
      await db.validation.deleteMany({ where: { shop } });
      break;

    default:
      console.log(`Unhandled webhook topic: ${topic}`);
      break;
  }

  // Always return 200 OK to acknowledge receipt
  return new Response(null, { status: 200 });
};
