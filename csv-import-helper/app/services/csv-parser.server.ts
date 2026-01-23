import Papa from "papaparse";

// Required Shopify product CSV headers
const REQUIRED_HEADERS = [
  "Title",
  "Handle",
];

const OPTIONAL_HEADERS = [
  "Body (HTML)",
  "Vendor",
  "Product Category",
  "Type",
  "Tags",
  "Published",
  "Option1 Name",
  "Option1 Value",
  "Option2 Name",
  "Option2 Value",
  "Option3 Name",
  "Option3 Value",
  "Variant SKU",
  "Variant Grams",
  "Variant Inventory Tracker",
  "Variant Inventory Qty",
  "Variant Inventory Policy",
  "Variant Fulfillment Service",
  "Variant Price",
  "Variant Compare At Price",
  "Variant Requires Shipping",
  "Variant Taxable",
  "Variant Barcode",
  "Image Src",
  "Image Position",
  "Image Alt Text",
  "Gift Card",
  "SEO Title",
  "SEO Description",
  "Google Shopping / Google Product Category",
  "Google Shopping / Gender",
  "Google Shopping / Age Group",
  "Google Shopping / MPN",
  "Google Shopping / Condition",
  "Google Shopping / Custom Product",
  "Google Shopping / Custom Label 0",
  "Google Shopping / Custom Label 1",
  "Google Shopping / Custom Label 2",
  "Google Shopping / Custom Label 3",
  "Google Shopping / Custom Label 4",
  "Variant Image",
  "Variant Weight Unit",
  "Variant Tax Code",
  "Cost per item",
  "Included / United States",
  "Price / United States",
  "Compare At Price / United States",
  "Included / International",
  "Price / International",
  "Compare At Price / International",
  "Status",
];

export interface CSVError {
  line: number;
  column?: string;
  type: string;
  message: string;
  severity: "error" | "warning";
}

export interface ValidationResult {
  totalRows: number;
  errors: CSVError[];
  warnings: CSVError[];
  headers: string[];
  data: any[];
}

export async function validateCSV(
  csvContent: string,
  fileName: string
): Promise<ValidationResult> {
  const errors: CSVError[] = [];
  const warnings: CSVError[] = [];

  // Check for BOM (Byte Order Mark)
  if (csvContent.charCodeAt(0) === 0xfeff) {
    warnings.push({
      line: 0,
      type: "bom_detected",
      message: "BOM (Byte Order Mark) detected at start of file. This might cause issues.",
      severity: "warning",
    });
    csvContent = csvContent.substring(1);
  }

  // Check for curly quotes
  const curlyQuotePattern = /[""'']/g;
  const curlyQuoteMatches = csvContent.match(curlyQuotePattern);
  if (curlyQuoteMatches) {
    errors.push({
      line: 0,
      type: "curly_quotes",
      message: `Found ${curlyQuoteMatches.length} curly quotes. Excel and Word often insert these instead of straight quotes ("). Shopify requires straight quotes.`,
      severity: "error",
    });
  }

  // Check for CRLF line endings
  const hasCRLF = csvContent.includes("\r\n");
  const hasLF = csvContent.includes("\n") && !csvContent.includes("\r\n");
  const hasCR = csvContent.includes("\r") && !csvContent.includes("\r\n");

  if (hasCRLF) {
    warnings.push({
      line: 0,
      type: "line_endings",
      message: "File uses CRLF (Windows) line endings. Shopify prefers LF (Unix) line endings.",
      severity: "warning",
    });
  } else if (hasCR) {
    errors.push({
      line: 0,
      type: "line_endings",
      message: "File uses CR (old Mac) line endings. This will cause parsing errors. Convert to LF.",
      severity: "error",
    });
  }

  // Parse CSV
  const parseResult = Papa.parse(csvContent, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (header) => header.trim(),
  });

  if (parseResult.errors.length > 0) {
    parseResult.errors.forEach((error) => {
      errors.push({
        line: error.row || 0,
        type: "parse_error",
        message: error.message,
        severity: "error",
      });
    });
  }

  const headers = parseResult.meta.fields || [];
  const data = parseResult.data;

  // Check for required headers
  const missingHeaders = REQUIRED_HEADERS.filter(
    (required) => !headers.includes(required)
  );

  if (missingHeaders.length > 0) {
    errors.push({
      line: 1,
      type: "missing_headers",
      message: `Missing required headers: ${missingHeaders.join(", ")}. Your CSV must include ${REQUIRED_HEADERS.join(" and ")}.`,
      severity: "error",
    });
  }

  // Check for extra spaces in headers
  headers.forEach((header, index) => {
    if (header !== header.trim()) {
      warnings.push({
        line: 1,
        column: header,
        type: "header_spacing",
        message: `Header "${header}" has leading or trailing spaces. This might cause issues.`,
        severity: "warning",
      });
    }
  });

  // Validate data rows
  data.forEach((row: any, index) => {
    const lineNumber = index + 2; // +2 because index is 0-based and header is line 1

    // Check for empty required fields
    REQUIRED_HEADERS.forEach((header) => {
      if (!row[header] || row[header].trim() === "") {
        errors.push({
          line: lineNumber,
          column: header,
          type: "empty_required_field",
          message: `Row ${lineNumber}: Required field "${header}" is empty.`,
          severity: "error",
        });
      }
    });

    // Check SKU format (if present)
    if (row["Variant SKU"]) {
      const sku = row["Variant SKU"];
      if (sku.includes(" ")) {
        warnings.push({
          line: lineNumber,
          column: "Variant SKU",
          type: "sku_spacing",
          message: `Row ${lineNumber}: SKU "${sku}" contains spaces. Consider using hyphens or underscores instead.`,
          severity: "warning",
        });
      }
    }

    // Check for very long handles (max 255 characters)
    if (row["Handle"] && row["Handle"].length > 255) {
      errors.push({
        line: lineNumber,
        column: "Handle",
        type: "handle_too_long",
        message: `Row ${lineNumber}: Handle exceeds 255 characters (${row["Handle"].length} chars). Shopify will reject this.`,
        severity: "error",
      });
    }

    // Check for trailing spaces in values
    Object.entries(row).forEach(([key, value]) => {
      if (typeof value === "string" && value !== value.trim()) {
        warnings.push({
          line: lineNumber,
          column: key,
          type: "value_spacing",
          message: `Row ${lineNumber}, Column "${key}": Value has leading/trailing spaces.`,
          severity: "warning",
        });
      }
    });
  });

  return {
    totalRows: data.length,
    errors,
    warnings,
    headers,
    data,
  };
}
