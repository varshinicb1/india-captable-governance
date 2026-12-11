import { NextResponse } from "next/server";
import { appBaseUrl } from "@/lib/email/mailer";

/** OpenAPI 3.1 description of the read-only REST API. Public: it describes shapes, never data. */
export function openApiDocument(base: string) {
  const err = { $ref: "#/components/responses/Error" };
  const slug = { name: "slug", in: "path", required: true, schema: { type: "string" }, description: "Company slug from GET /companies" };
  return {
    openapi: "3.1.0",
    info: {
      title: "Stakethread API",
      version: "1.0.0",
      summary: "Read-only access to cap tables, share ledgers and compliance deadlines for Indian companies.",
      description:
        "Create a key in Settings > Security & API. Keys belong to one organisation and only ever see its companies. " +
        "PAN, addresses, bank details and private notes are never returned. For Claude, ChatGPT and other AI assistants, use the MCP connector at " +
        `${base}/mcp instead; it signs in with OAuth and can only save drafts for a person to review.`,
      contact: { name: "Stakethread", url: `${base}/contact` },
    },
    servers: [{ url: `${base}/api/v1` }],
    security: [{ apiKey: [] }],
    components: {
      securitySchemes: { apiKey: { type: "http", scheme: "bearer", description: "Organisation API key, stk_live_…" } },
      responses: {
        Error: {
          description: "Error",
          content: { "application/json": { schema: { type: "object", properties: { error: { type: "string" }, code: { type: "string" } }, required: ["error", "code"] } } },
        },
      },
      schemas: {
        Company: {
          type: "object",
          properties: {
            slug: { type: "string" },
            name: { type: "string" },
            cin: { type: ["string", "null"] },
            sector: { type: ["string", "null"] },
            city: { type: ["string", "null"] },
            state: { type: ["string", "null"] },
            stage: { type: ["string", "null"] },
            incorporationYear: { type: ["integer", "null"] },
            faceValueInr: { type: ["number", "null"] },
            authorisedShares: { type: ["number", "null"] },
            latestValuationInr: { type: ["number", "null"] },
          },
        },
        Holding: {
          type: "object",
          properties: {
            id: { type: "string" },
            holder: { type: "string" },
            holderType: { type: "string" },
            kind: { type: "string", description: "equity, ccps, esop, ccd, safe, warrant…" },
            series: { type: ["string", "null"] },
            shares: { type: "number" },
            vestedShares: { type: "number" },
            pctIssued: { type: ["number", "null"], description: "Percent of issued equity and CCPS" },
            pctFullyDiluted: { type: ["number", "null"] },
            investedInr: { type: ["number", "null"] },
            issueDate: { type: ["string", "null"] },
          },
        },
        LedgerEvent: {
          type: "object",
          properties: {
            id: { type: "string" },
            eventType: { type: "string" },
            eventDate: { type: "string" },
            kind: { type: "string" },
            series: { type: ["string", "null"] },
            holder: { type: "string" },
            counterparty: { type: ["string", "null"] },
            quantity: { type: "number" },
            pricePerUnit: { type: ["number", "null"] },
            amountInr: { type: ["number", "null"] },
          },
        },
        Deadline: {
          type: "object",
          properties: {
            id: { type: "string" },
            company: { type: "string" },
            title: { type: "string" },
            authority: { type: "string" },
            dueDate: { type: "string", format: "date" },
            status: { type: "string" },
            penaltyRisk: { type: "string" },
          },
        },
      },
    },
    paths: {
      "/companies": {
        get: {
          operationId: "listCompanies",
          summary: "Companies in your organisation",
          "x-required-scope": "companies:read",
          responses: { "200": { description: "OK", content: { "application/json": { schema: { type: "object", properties: { data: { type: "array", items: { $ref: "#/components/schemas/Company" } } } } } } }, "401": err, "403": err, "429": err },
        },
      },
      "/companies/{slug}": {
        get: {
          operationId: "getCompany",
          summary: "One company",
          "x-required-scope": "companies:read",
          parameters: [slug],
          responses: { "200": { description: "OK", content: { "application/json": { schema: { type: "object", properties: { data: { $ref: "#/components/schemas/Company" } } } } } }, "401": err, "404": err },
        },
      },
      "/companies/{slug}/cap-table": {
        get: {
          operationId: "getCapTable",
          summary: "Current cap table with issued and fully diluted percentages",
          "x-required-scope": "captable:read",
          parameters: [slug],
          responses: {
            "200": {
              description: "OK",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      company: { type: "string" },
                      asOf: { type: "string", format: "date-time" },
                      totals: { type: "object", properties: { instruments: { type: "integer" }, sharesIssued: { type: "number" }, fullyDiluted: { type: "number" } } },
                      data: { type: "array", items: { $ref: "#/components/schemas/Holding" } },
                    },
                  },
                },
              },
            },
            "401": err,
            "404": err,
          },
        },
      },
      "/companies/{slug}/ledger": {
        get: {
          operationId: "getShareLedger",
          summary: "Securities ledger: allotments, transfers and grants, oldest first",
          "x-required-scope": "captable:read",
          parameters: [slug],
          responses: { "200": { description: "OK", content: { "application/json": { schema: { type: "object", properties: { company: { type: "string" }, data: { type: "array", items: { $ref: "#/components/schemas/LedgerEvent" } } } } } } }, "401": err, "404": err },
        },
      },
      "/deadlines": {
        get: {
          operationId: "listDeadlines",
          summary: "MCA, tax and other compliance deadlines across your companies",
          "x-required-scope": "compliance:read",
          parameters: [{ name: "include", in: "query", required: false, schema: { type: "string", enum: ["filed"] }, description: "Also return deadlines already filed" }],
          responses: { "200": { description: "OK", content: { "application/json": { schema: { type: "object", properties: { data: { type: "array", items: { $ref: "#/components/schemas/Deadline" } } } } } } }, "401": err },
        },
      },
    },
  };
}

export function openApiResponse(req: Request) {
  return NextResponse.json(openApiDocument(appBaseUrl(req)), {
    headers: { "cache-control": "public, max-age=3600", "access-control-allow-origin": "*" },
  });
}
