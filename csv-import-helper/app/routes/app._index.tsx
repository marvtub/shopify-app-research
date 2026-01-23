import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData, useNavigate } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  Button,
  BlockStack,
  Text,
  InlineGrid,
  Box,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import db from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);

  // Get recent validations
  const recentValidations = await db.validation.findMany({
    where: { shop: session.shop },
    orderBy: { createdAt: "desc" },
    take: 5,
  });

  // Get statistics
  const totalValidations = await db.validation.count({
    where: { shop: session.shop },
  });

  const totalErrors = await db.validation.aggregate({
    where: { shop: session.shop },
    _sum: { totalErrors: true },
  });

  return json({
    shop: session.shop,
    recentValidations,
    stats: {
      totalValidations,
      totalErrors: totalErrors._sum.totalErrors || 0,
    },
  });
};

export default function Index() {
  const { shop, recentValidations, stats } = useLoaderData<typeof loader>();
  const navigate = useNavigate();

  return (
    <Page
      title="CSV Import Helper"
      subtitle="AI-powered CSV validation and import for Shopify"
      primaryAction={{
        content: "Upload CSV",
        onAction: () => navigate("/app/upload"),
      }}
    >
      <Layout>
        <Layout.Section>
          <BlockStack gap="500">
            {/* Statistics Cards */}
            <InlineGrid columns={{ xs: 1, sm: 2 }} gap="400">
              <Card>
                <BlockStack gap="200">
                  <Text as="h2" variant="headingMd">
                    Total Validations
                  </Text>
                  <Text as="p" variant="heading2xl">
                    {stats.totalValidations}
                  </Text>
                </BlockStack>
              </Card>
              <Card>
                <BlockStack gap="200">
                  <Text as="h2" variant="headingMd">
                    Errors Fixed
                  </Text>
                  <Text as="p" variant="heading2xl">
                    {stats.totalErrors}
                  </Text>
                </BlockStack>
              </Card>
            </InlineGrid>

            {/* Welcome Card */}
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingLg">
                  Welcome to CSV Import Helper
                </Text>
                <Text as="p" variant="bodyMd">
                  Upload your CSV files and let AI help you fix common import
                  errors. Our intelligent system detects formatting issues,
                  provides plain English explanations, and offers one-click
                  fixes.
                </Text>
                <Box>
                  <Button variant="primary" onClick={() => navigate("/app/upload")}>
                    Get Started
                  </Button>
                </Box>
              </BlockStack>
            </Card>

            {/* Recent Validations */}
            {recentValidations.length > 0 && (
              <Card>
                <BlockStack gap="300">
                  <Text as="h2" variant="headingLg">
                    Recent Validations
                  </Text>
                  {recentValidations.map((validation) => (
                    <Card key={validation.id}>
                      <BlockStack gap="200">
                        <Text as="h3" variant="headingMd">
                          {validation.fileName}
                        </Text>
                        <Text as="p" variant="bodySm" tone="subdued">
                          {new Date(validation.createdAt).toLocaleDateString()} •{" "}
                          {validation.totalErrors} errors •{" "}
                          {validation.totalRows} rows
                        </Text>
                        <Text as="p" variant="bodySm">
                          Status: {validation.status}
                        </Text>
                      </BlockStack>
                    </Card>
                  ))}
                  <Box>
                    <Button onClick={() => navigate("/app/history")}>
                      View All History
                    </Button>
                  </Box>
                </BlockStack>
              </Card>
            )}
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
