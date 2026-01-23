import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json, redirect } from "@remix-run/node";
import { Form, useActionData, useNavigation, useSubmit } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  BlockStack,
  Text,
  DropZone,
  Thumbnail,
  Banner,
  Button,
  InlineStack,
} from "@shopify/polaris";
import { NoteIcon } from "@shopify/polaris-icons";
import { useState, useCallback } from "react";
import { authenticate } from "../shopify.server";
import { validateCSV } from "../services/csv-parser.server";
import { analyzeCSVErrors } from "../services/claude-ai.server";
import db from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);
  return null;
};

// Constants
const MAX_FILE_SIZE = 15 * 1024 * 1024; // 15MB in bytes

/**
 * Sanitizes filename to prevent XSS and path traversal attacks
 */
function sanitizeFilename(filename: string): string {
  return filename
    .replace(/[^a-zA-Z0-9._-]/g, "_") // Remove special characters
    .replace(/\.{2,}/g, ".")          // Remove consecutive dots (..)
    .replace(/^\.+/, "")              // Remove leading dots
    .slice(0, 255);                   // Limit to 255 chars
}

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const formData = await request.formData();

  // Validate file exists and is a File object
  const fileEntry = formData.get("file");
  if (!fileEntry || typeof fileEntry === "string") {
    return json(
      { error: "No file uploaded" },
      { status: 400 }
    );
  }

  const file = fileEntry as File;

  // Validate file extension
  if (!file.name.endsWith(".csv")) {
    return json(
      { error: "Please upload a valid CSV file" },
      { status: 400 }
    );
  }

  // Validate file size (15MB limit per Shopify spec)
  if (file.size > MAX_FILE_SIZE) {
    const sizeMB = (file.size / 1024 / 1024).toFixed(1);
    return json(
      { error: `File size exceeds 15MB limit (${sizeMB}MB). Please split your CSV into smaller files.` },
      { status: 400 }
    );
  }

  // Validate file is not empty
  if (file.size === 0) {
    return json(
      { error: "Uploaded file is empty" },
      { status: 400 }
    );
  }

  try {
    // Read file content
    const fileContent = await file.text();

    // Validate CSV
    const validationResult = await validateCSV(fileContent, file.name);

    // Get AI explanations for errors
    const allErrors = [...validationResult.errors, ...validationResult.warnings];
    const csvSnippet = fileContent.split("\n").slice(0, 10).join("\n");
    const aiExplanations = await analyzeCSVErrors(allErrors, csvSnippet);

    // Create a map of error type to AI explanation
    const explanationMap = new Map(
      aiExplanations.map((exp) => [exp.errorType, exp])
    );

    // Save validation and errors in a single transaction
    // This ensures data consistency - both writes succeed or both fail
    const validation = await db.$transaction(async (tx) => {
      // Create validation record
      const val = await tx.validation.create({
        data: {
          shop: session.shop,
          fileName: sanitizeFilename(file.name),
          fileSize: file.size,
          totalRows: validationResult.totalRows,
          totalErrors: validationResult.errors.length,
          totalWarnings: validationResult.warnings.length,
          status: validationResult.errors.length > 0 ? "validated" : "ready",
        },
      });

      // Create error records if any errors found
      if (allErrors.length > 0) {
        await tx.validationError.createMany({
          data: allErrors.map((error) => {
            const explanation = explanationMap.get(error.type);
            return {
              validationId: val.id,
              lineNumber: error.line,
              column: error.column || "",
              errorType: error.type,
              errorMessage: explanation?.plainEnglish || error.message,
              severity: error.severity,
            };
          }),
        });
      }

      return val;
    });

    // Redirect to validation results
    return redirect(`/app/validate/${validation.id}`);
  } catch (error) {
    console.error("CSV validation error:", error);
    return json(
      { error: "Failed to validate CSV file" },
      { status: 500 }
    );
  }
};

export default function Upload() {
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const submit = useSubmit();
  const [files, setFiles] = useState<File[]>([]);

  const isLoading = navigation.state === "submitting";

  const handleDropZoneDrop = useCallback(
    (_dropFiles: File[], acceptedFiles: File[], _rejectedFiles: File[]) => {
      setFiles((files) => [...files, ...acceptedFiles]);
    },
    []
  );

  const handleUpload = () => {
    if (files.length === 0) return;

    const formData = new FormData();
    formData.append("file", files[0]);
    submit(formData, { method: "post", encType: "multipart/form-data" });
  };

  const fileUpload = !files.length && <DropZone.FileUpload />;
  const uploadedFiles = files.length > 0 && (
    <div style={{ padding: "0" }}>
      <InlineStack gap="400" blockAlign="center">
        <Thumbnail
          size="small"
          alt={files[0].name}
          source={NoteIcon}
        />
        <div>
          {files[0].name}{" "}
          <Text as="p" variant="bodySm" tone="subdued">
            {(files[0].size / 1024).toFixed(2)} KB
          </Text>
        </div>
      </InlineStack>
    </div>
  );

  return (
    <Page
      title="Upload CSV File"
      subtitle="Upload your Shopify product CSV for AI-powered validation"
      backAction={{ url: "/app" }}
    >
      <Layout>
        <Layout.Section>
          <BlockStack gap="500">
            {actionData?.error && (
              <Banner tone="critical">
                <p>{actionData.error}</p>
              </Banner>
            )}

            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  Select CSV File
                </Text>
                <Text as="p" variant="bodyMd" tone="subdued">
                  Upload a Shopify product CSV file (max 15MB). The file will
                  be analyzed for common errors and formatting issues.
                </Text>

                <DropZone
                  accept=".csv"
                  type="file"
                  onDrop={handleDropZoneDrop}
                  allowMultiple={false}
                >
                  {uploadedFiles}
                  {fileUpload}
                </DropZone>

                {files.length > 0 && (
                  <InlineStack gap="300">
                    <Button
                      variant="primary"
                      onClick={handleUpload}
                      loading={isLoading}
                    >
                      Validate CSV
                    </Button>
                    <Button
                      onClick={() => setFiles([])}
                      disabled={isLoading}
                    >
                      Clear
                    </Button>
                  </InlineStack>
                )}
              </BlockStack>
            </Card>

            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">
                  What we check for:
                </Text>
                <BlockStack gap="200">
                  <Text as="p" variant="bodyMd">
                    ✓ Missing or incorrect headers
                  </Text>
                  <Text as="p" variant="bodyMd">
                    ✓ Curly quotes vs straight quotes
                  </Text>
                  <Text as="p" variant="bodyMd">
                    ✓ Line ending issues (CRLF vs LF)
                  </Text>
                  <Text as="p" variant="bodyMd">
                    ✓ UTF-8 encoding problems
                  </Text>
                  <Text as="p" variant="bodyMd">
                    ✓ Invalid SKU formats
                  </Text>
                  <Text as="p" variant="bodyMd">
                    ✓ Missing required fields
                  </Text>
                </BlockStack>
              </BlockStack>
            </Card>
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
