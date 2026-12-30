// Tool parameters, written once in Zod (DECISIONS.md 49). The MCP server uses the Zod schemas directly; the Gemini
// loop gets JSON Schema generated from them (toGemini), checked equal to the hand-written declarations used in v1b-v5.
import { z } from "zod";

export const toGemini = (schema) => {
  const { $schema, ...rest } = z.toJSONSchema(schema, { io: "input" });
  return rest;
};

export const ISSUE = z.object({
  element: z.string().describe("CSS selector of the element, exactly as screenshot_page returned it."),
  section: z.string().describe("Design spec section id the issue breaks, e.g. \"2\" or \"3\"."),
  theme: z.enum(["light", "dark", "both"]).describe("Theme in which the value was measured."),
  measured: z.array(z.object({ property: z.string(), value: z.string() }))
    .describe("The measured values that break the rule, copied from tool results: colours as #RRGGBB, sizes in px, font weights, font family, contrast ratio, or the exact text."),
  expected: z.string().describe("What the rule requires, from the design spec."),
  description: z.string().describe("One sentence: what is wrong."),
});

export const ROW_ACTION = z.object({
  row_id: z.string().describe("row_id of a compare_to_spec row, e.g. \"R3\"."),
  action: z.enum(["report", "dismiss", "ask_human"]).describe("report = it breaks the design system; dismiss = a sentence in the sections you read allows it; ask_human = you cannot decide."),
  spec_quote: z.string().optional().describe("dismiss only: the sentence that allows it, copied word for word from a section you read (at least 15 characters)."),
  reason: z.string().optional().describe("One sentence. Required for dismiss and ask_human."),
});

export const PARAMS = {
  screenshot_page: z.object({
    url: z.string(),
    viewport: z.enum(["desktop", "mobile"]).optional().describe("desktop = 1440px wide, mobile = 375px. Default desktop."),
    theme: z.enum(["light", "dark"]).optional().describe("Site colour theme. Default light."),
  }),
  check_contrast: z.object({
    fg: z.string().describe("Text colour, #RRGGBB or rgb()."),
    bg: z.string().describe("Background colour, #RRGGBB or rgb()."),
    fontSizePx: z.number().optional(),
    fontWeight: z.number().optional(),
  }),
  compare_to_spec: z.object({ url: z.string() }),
  read_design_spec: z.object({ section: z.string().optional().describe("Section id from the table of contents, e.g. \"2\" or \"6.0a\".") }),
  save_report: z.object({
    issues: z.array(ISSUE),
    needs_human: z.array(z.string()).describe("Things you could not decide and a person should look at."),
  }),
  save_report_v5: z.object({
    rows: z.array(ROW_ACTION).describe("One entry for every row compare_to_spec returned."),
    issues: z.array(ISSUE).describe("Issues that are not a compare_to_spec row (same format as before); can be empty."),
    needs_human: z.array(z.string()).describe("Other things you could not decide and a person should look at."),
  }),
};

// Final-answer shapes, also the response schema of the wrap-up call after a limit (v3.1).
export const REPORT = z.object({ issues: z.array(ISSUE), needs_human: z.array(z.string()) });
export const REPORT_V5 = z.object({ rows: z.array(ROW_ACTION), issues: z.array(ISSUE), needs_human: z.array(z.string()) });
