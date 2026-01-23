import Anthropic from "@anthropic-ai/sdk";

// Lazy initialization to prevent crash when API key is missing
let anthropic: Anthropic | null = null;

function getAnthropicClient(): Anthropic | null {
  if (!process.env.CLAUDE_API_KEY) {
    return null;
  }

  if (!anthropic) {
    anthropic = new Anthropic({
      apiKey: process.env.CLAUDE_API_KEY,
    });
  }

  return anthropic;
}

export interface CSVErrorExplanation {
  errorType: string;
  plainEnglish: string;
  whyItHappens: string;
  howToFix: string;
  impact: string;
}

/**
 * Analyzes CSV errors using Claude AI and returns plain English explanations
 * Includes a 10-second timeout to prevent hanging requests
 */
export async function analyzeCSVErrors(
  errors: Array<{
    line: number;
    column?: string;
    type: string;
    message: string;
    severity: string;
  }>,
  csvSnippet?: string
): Promise<CSVErrorExplanation[]> {
  const client = getAnthropicClient();

  if (!client) {
    console.warn("CLAUDE_API_KEY not set, skipping AI analysis");
    return errors.map((error) => generateFallbackExplanation(error.type));
  }

  // Group errors by type to avoid redundant API calls
  const errorTypes = [...new Set(errors.map((e) => e.type))];

  try {
    const prompt = buildAnalysisPrompt(errorTypes, errors, csvSnippet);

    // Create a timeout promise (10 seconds)
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => {
        reject(new Error("AI request timeout after 10 seconds"));
      }, 10000);
    });

    // Race between AI request and timeout
    const message = await Promise.race([
      client.messages.create({
        model: "claude-3-5-sonnet-20241022",
        max_tokens: 2000,
        messages: [
          {
            role: "user",
            content: prompt,
          },
        ],
      }),
      timeoutPromise,
    ]);

    // Check if response has content
    if (!message.content || message.content.length === 0) {
      console.error("Empty AI response received");
      return errorTypes.map(generateFallbackExplanation);
    }

    const response = message.content[0];
    if (response.type === "text") {
      return parseAIResponse(response.text, errorTypes);
    }

    return errorTypes.map(generateFallbackExplanation);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);

    if (errorMessage.includes("timeout")) {
      console.warn("AI request timed out, using fallback explanations");
    } else {
      console.error("Claude API error:", error);
    }

    // Fall back to predefined explanations if API fails or times out
    return errorTypes.map(generateFallbackExplanation);
  }
}

/**
 * Builds the prompt for Claude AI
 */
function buildAnalysisPrompt(
  errorTypes: string[],
  errors: Array<any>,
  csvSnippet?: string
): string {
  return `You are a CSV import expert helping Shopify merchants fix their product CSV files. Analyze these errors and provide clear, helpful explanations.

**Errors Found:**
${errorTypes.map((type, i) => `${i + 1}. ${type}`).join("\n")}

**Error Details:**
${errors.slice(0, 10).map((e) => `- Line ${e.line}: ${e.message}`).join("\n")}

${csvSnippet ? `**CSV Preview:**\n${csvSnippet.split("\n").slice(0, 5).join("\n")}\n` : ""}

For EACH error type, provide:

1. **Plain English Explanation**: What this error means in simple terms
2. **Why It Happens**: Common causes (e.g., "Excel adds curly quotes when you paste from Word")
3. **How to Fix**: Specific steps to resolve it
4. **Impact**: What happens if this isn't fixed

Format your response as JSON array:
[
  {
    "errorType": "curly_quotes",
    "plainEnglish": "Your CSV contains curly quotes (" ") instead of straight quotes (\\").",
    "whyItHappens": "This happens when you copy text from Word or Google Docs, which automatically converts straight quotes to typographic curly quotes.",
    "howToFix": "Replace all curly quotes with straight quotes. In most editors, use Find & Replace: Find " or " and replace with \\"",
    "impact": "Shopify will reject this import because CSV files require standard ASCII straight quotes."
  }
]

Return ONLY the JSON array, no other text.`;
}

/**
 * Parses the AI response into structured explanations
 */
function parseAIResponse(
  response: string,
  errorTypes: string[]
): CSVErrorExplanation[] {
  try {
    // Extract JSON from response (Claude might include extra text)
    const jsonMatch = response.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      throw new Error("No JSON found in response");
    }

    const parsed = JSON.parse(jsonMatch[0]);

    // Ensure we have explanations for all error types
    const explanations = new Map<string, CSVErrorExplanation>();
    parsed.forEach((exp: CSVErrorExplanation) => {
      explanations.set(exp.errorType, exp);
    });

    return errorTypes.map((type) =>
      explanations.get(type) || generateFallbackExplanation(type)
    );
  } catch (error) {
    console.error("Failed to parse AI response:", error);
    return errorTypes.map(generateFallbackExplanation);
  }
}

/**
 * Generates fallback explanations when AI is unavailable
 */
export function generateFallbackExplanation(
  errorType: string
): CSVErrorExplanation {
  const explanations: Record<string, CSVErrorExplanation> = {
    curly_quotes: {
      errorType: "curly_quotes",
      plainEnglish: 'Your CSV contains curly quotes (" ") instead of straight quotes (").',
      whyItHappens:
        "This happens when you copy text from Word, Google Docs, or Pages. These programs automatically convert straight quotes to typographic curly quotes for better readability.",
      howToFix:
        'Use Find & Replace in your text editor: Find " or " and replace with ". Or save your CSV using a plain text editor like Notepad or TextEdit in plain text mode.',
      impact:
        "Shopify will reject this import because CSV files require standard ASCII straight quotes. Your products won't be imported.",
    },
    line_endings: {
      errorType: "line_endings",
      plainEnglish:
        "Your CSV uses the wrong line ending format (CRLF or CR instead of LF).",
      whyItHappens:
        "Different operating systems use different line endings: Windows uses CRLF (\\r\\n), old Mac uses CR (\\r), and Unix/modern Mac uses LF (\\n). Excel on Windows often saves with CRLF.",
      howToFix:
        "Open the file in a code editor (VS Code, Sublime Text) and change line endings to LF. In VS Code: click CRLF in the bottom right corner and select LF.",
      impact:
        "Shopify prefers LF line endings. CRLF might work but can cause parsing issues. CR line endings will definitely cause import failures.",
    },
    missing_headers: {
      errorType: "missing_headers",
      plainEnglish:
        "Your CSV is missing required column headers like 'Title' or 'Handle'.",
      whyItHappens:
        "This usually happens when: 1) You created a CSV from scratch and forgot headers, 2) Your export tool didn't include headers, or 3) The first row was accidentally deleted.",
      howToFix:
        "Add a header row as the first line of your CSV. Required headers are 'Title' and 'Handle'. See Shopify's CSV template for all available headers.",
      impact:
        "Shopify won't know which column contains which data. Your import will fail completely.",
    },
    empty_required_field: {
      errorType: "empty_required_field",
      plainEnglish:
        "Some rows are missing required information like Title or Handle.",
      whyItHappens:
        "This happens when products are incomplete in your source data, or when cells are accidentally deleted during editing.",
      howToFix:
        "Review each row and fill in the required fields. Every product must have at least a Title and Handle.",
      impact:
        "Products with missing required fields will be skipped during import. You'll lose these products.",
    },
    handle_too_long: {
      errorType: "handle_too_long",
      plainEnglish:
        "Product handles exceed Shopify's 255 character limit.",
      whyItHappens:
        "Handles are often auto-generated from product titles. Very long titles create very long handles.",
      howToFix:
        "Shorten the handle to 255 characters or less. Handles are URL-friendly versions of product names (lowercase, hyphens, no spaces).",
      impact:
        "Shopify will reject products with handles over 255 characters. These products won't be imported.",
    },
    sku_spacing: {
      errorType: "sku_spacing",
      plainEnglish:
        "Some SKUs contain spaces, which isn't recommended.",
      whyItHappens:
        "SKUs with spaces can come from inventory systems that allow spaces, or manual data entry.",
      howToFix:
        "Replace spaces with hyphens (-) or underscores (_). For example: 'SHIRT 001' becomes 'SHIRT-001' or 'SHIRT_001'.",
      impact:
        "While Shopify accepts SKUs with spaces, they can cause issues with barcode scanners and inventory systems. Not critical but should be fixed.",
    },
    parse_error: {
      errorType: "parse_error",
      plainEnglish:
        "The CSV file has structural issues that prevent it from being read correctly.",
      whyItHappens:
        "Common causes: unescaped quotes, mismatched columns, or corrupted file data.",
      howToFix:
        "Open the file in a CSV validator or spreadsheet program. Look for rows with missing or extra columns. Ensure all quotes are properly escaped.",
      impact:
        "The CSV cannot be parsed correctly. Import will fail or produce incorrect results.",
    },
    bom_detected: {
      errorType: "bom_detected",
      plainEnglish:
        "Your CSV file starts with a BOM (Byte Order Mark).",
      whyItHappens:
        "Some programs (especially Excel on Windows) add a BOM to UTF-8 files to indicate encoding.",
      howToFix:
        "Save the file as 'UTF-8 without BOM' in your text editor. Most modern editors have this option.",
      impact:
        "Usually not critical, but can cause the first column header to be misread. Best to remove it.",
    },
    header_spacing: {
      errorType: "header_spacing",
      plainEnglish:
        "Column headers have extra spaces before or after the text.",
      whyItHappens:
        "Accidental spaces added during manual editing or export formatting issues.",
      howToFix:
        "Remove leading and trailing spaces from headers. Headers should be exact: 'Title' not ' Title ' or 'Title  '.",
      impact:
        "Shopify might not recognize headers with extra spaces, treating them as different columns. This causes import failures.",
    },
    value_spacing: {
      errorType: "value_spacing",
      plainEnglish:
        "Some values have extra spaces at the beginning or end.",
      whyItHappens:
        "Spaces can be accidentally added during data entry or come from poorly formatted exports.",
      howToFix:
        "Use your spreadsheet's TRIM function to remove extra spaces, or use Find & Replace to clean them up.",
      impact:
        "Leading/trailing spaces in product titles or handles can cause display issues and create duplicate-looking products.",
    },
  };

  return (
    explanations[errorType] || {
      errorType,
      plainEnglish: `Error of type '${errorType}' was found in your CSV.`,
      whyItHappens: "This error was detected during CSV validation.",
      howToFix: "Review the error message and correct the issue in your CSV file.",
      impact: "This may prevent successful import to Shopify.",
    }
  );
}

/**
 * Get a single explanation for a specific error type
 */
export function getErrorExplanation(errorType: string): CSVErrorExplanation {
  return generateFallbackExplanation(errorType);
}
