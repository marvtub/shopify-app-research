import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData, useNavigate } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  BlockStack,
  Text,
  Badge,
  Button,
  InlineStack,
  Banner,
  List,
  Box,
  Divider,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import { getErrorExplanation } from "../services/claude-ai.server";
import db from "../db.server";

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const { id } = params;

  if (!id) {
    throw new Response("Not Found", { status: 404 });
  }

  // Get validation record
  const validation = await db.validation.findUnique({
    where: { id, shop: session.shop },
    include: {
      errors: {
        orderBy: { lineNumber: "asc" },
      },
    },
  });

  if (!validation) {
    throw new Response("Not Found", { status: 404 });
  }

  // Get AI explanations for unique error types
  const uniqueErrorTypes = [...new Set(validation.errors.map((e) => e.errorType))];
  const explanations = uniqueErrorTypes.map((type) => ({
    type,
    ...getErrorExplanation(type),
  }));

  return json({
    validation,
    explanations,
  });
};

export default function ValidateResults() {
  const { validation, explanations } = useLoaderData<typeof loader>();
  const navigate = useNavigate();

  const hasErrors = validation.totalErrors > 0;
  const hasWarnings = validation.totalWarnings > 0;

  // Group errors by type
  const errorsByType = validation.errors.reduce((acc, error) => {
    if (!acc[error.errorType]) {
      acc[error.errorType] = [];
    }
    acc[error.errorType].push(error);
    return acc;
  }, {} as Record<string, typeof validation.errors>);

  return (
    <Page
      title={`Validation Results: ${validation.fileName}`}
      subtitle={`${validation.totalRows} rows • ${validation.totalErrors} errors • ${validation.totalWarnings} warnings`}
      backAction={{ url: "/app" }}
      primaryAction={
        !hasErrors
          ? {
              content: "Preview Import",
              onAction: () => navigate(`/app/preview/${validation.id}`),
            }
          : undefined
      }
      secondaryActions={[
        {
          content: "Upload New CSV",
          onAction: () => navigate("/app/upload"),
        },
      ]}
    >
      <Layout>
        <Layout.Section>
          <BlockStack gap="500">
            {/* Status Banner */}
            {hasErrors ? (
              <Banner tone="critical">
                <p>
                  <strong>Cannot import yet.</strong> Fix {validation.totalErrors} error
                  {validation.totalErrors !== 1 ? "s" : ""} before importing to Shopify.
                </p>
              </Banner>
            ) : hasWarnings ? (
              <Banner tone="warning">
                <p>
                  <strong>Ready to import with warnings.</strong> Your CSV will import, but you
                  should review {validation.totalWarnings} warning
                  {validation.totalWarnings !== 1 ? "s" : ""}.
                </p>
              </Banner>
            ) : (
              <Banner tone="success">
                <p>
                  <strong>Perfect!</strong> No errors found. Your CSV is ready to import to
                  Shopify.
                </p>
              </Banner>
            )}

            {/* Error Details by Type */}
            {Object.entries(errorsByType).map(([errorType, errors]) => {
              const explanation = explanations.find((e) => e.type === errorType);
              const isError = errors[0].severity === "error";

              return (
                <Card key={errorType}>
                  <BlockStack gap="400">
                    {/* Error Type Header */}
                    <InlineStack gap="300" blockAlign="center">
                      <Badge tone={isError ? "critical" : "warning"}>
                        {isError ? "Error" : "Warning"}
                      </Badge>
                      <Text as="h2" variant="headingLg">
                        {errorType.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase())}
                      </Text>
                      <Badge>{`${errors.length} occurrence${errors.length !== 1 ? "s" : ""}`}</Badge>
                    </InlineStack>

                    {explanation && (
                      <>
                        {/* Plain English Explanation */}
                        <Box paddingBlock="200">
                          <Text as="p" variant="bodyLg">
                            {explanation.plainEnglish}
                          </Text>
                        </Box>

                        <Divider />

                        {/* Why It Happens */}
                        <BlockStack gap="200">
                          <Text as="h3" variant="headingMd">
                            💡 Why this happens
                          </Text>
                          <Text as="p" variant="bodyMd" tone="subdued">
                            {explanation.whyItHappens}
                          </Text>
                        </BlockStack>

                        {/* How to Fix */}
                        <BlockStack gap="200">
                          <Text as="h3" variant="headingMd">
                            🔧 How to fix it
                          </Text>
                          <Text as="p" variant="bodyMd">
                            {explanation.howToFix}
                          </Text>
                        </BlockStack>

                        {/* Impact */}
                        <BlockStack gap="200">
                          <Text as="h3" variant="headingMd">
                            ⚠️ Impact if not fixed
                          </Text>
                          <Text as="p" variant="bodyMd" tone={isError ? "critical" : "caution"}>
                            {explanation.impact}
                          </Text>
                        </BlockStack>

                        <Divider />
                      </>
                    )}

                    {/* Affected Lines */}
                    <BlockStack gap="200">
                      <Text as="h3" variant="headingMd">
                        Affected lines ({errors.length})
                      </Text>
                      {errors.length <= 10 ? (
                        <List>
                          {errors.map((error) => (
                            <List.Item key={error.id}>
                              <Text as="span" variant="bodyMd">
                                <strong>Line {error.lineNumber}</strong>
                                {error.column && ` - Column: ${error.column}`}
                              </Text>
                            </List.Item>
                          ))}
                        </List>
                      ) : (
                        <>
                          <List>
                            {errors.slice(0, 5).map((error) => (
                              <List.Item key={error.id}>
                                <Text as="span" variant="bodyMd">
                                  <strong>Line {error.lineNumber}</strong>
                                  {error.column && ` - Column: ${error.column}`}
                                </Text>
                              </List.Item>
                            ))}
                          </List>
                          <Text as="p" variant="bodySm" tone="subdued">
                            ... and {errors.length - 5} more lines
                          </Text>
                        </>
                      )}
                    </BlockStack>
                  </BlockStack>
                </Card>
              );
            })}

            {/* Next Steps Card */}
            {hasErrors && (
              <Card>
                <BlockStack gap="300">
                  <Text as="h2" variant="headingLg">
                    Next Steps
                  </Text>
                  <List type="number">
                    <List.Item>Download or edit your original CSV file</List.Item>
                    <List.Item>Fix the errors listed above</List.Item>
                    <List.Item>Upload the corrected CSV again</List.Item>
                    <List.Item>Import to Shopify once validation passes</List.Item>
                  </List>
                  <Box paddingBlockStart="300">
                    <Button onClick={() => navigate("/app/upload")}>
                      Upload Corrected CSV
                    </Button>
                  </Box>
                </BlockStack>
              </Card>
            )}
          </BlockStack>
        </Layout.Section>

        {/* Sidebar with File Info */}
        <Layout.Section variant="oneThird">
          <BlockStack gap="400">
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">
                  File Information
                </Text>
                <BlockStack gap="200">
                  <Text as="p" variant="bodyMd">
                    <strong>Name:</strong> {validation.fileName}
                  </Text>
                  <Text as="p" variant="bodyMd">
                    <strong>Size:</strong> {(validation.fileSize / 1024).toFixed(2)} KB
                  </Text>
                  <Text as="p" variant="bodyMd">
                    <strong>Rows:</strong> {validation.totalRows}
                  </Text>
                  <Text as="p" variant="bodyMd">
                    <strong>Validated:</strong>{" "}
                    {new Date(validation.createdAt).toLocaleString()}
                  </Text>
                </BlockStack>
              </BlockStack>
            </Card>

            {!hasErrors && (
              <Card>
                <BlockStack gap="300">
                  <Text as="h2" variant="headingMd">
                    Ready to Import
                  </Text>
                  <Text as="p" variant="bodyMd">
                    Your CSV has been validated and is ready to import to Shopify.
                  </Text>
                  <Button
                    variant="primary"
                    onClick={() => navigate(`/app/preview/${validation.id}`)}
                  >
                    Preview Import
                  </Button>
                </BlockStack>
              </Card>
            )}
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
