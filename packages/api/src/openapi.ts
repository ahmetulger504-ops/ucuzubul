import { commercePaths } from "./commerce-schema.js";

/**
 * Generates an OpenAPI 3.1.0 specification for the UcuzuBul REST API
 * compatible with ChatGPT Actions, Swagger UI, and code generators.
 */
export function buildOpenApiSpec(serverUrl = "http://localhost:3001") {
  const sourceEnum = [
    "sahibinden",
    "dolap",
    "letgo",
    "gardrops",
    "kleinanzeigen",
    "leboncoin",
    "wallapop",
    "subito",
    "marktplaats",
    "ebay_uk",
    "gumtree",
    "ebay_us",
    "mercari_us",
  ];
  const listingSchema = {
    type: "object",
    required: ["title"],
    properties: {
      id: { type: "string" },
      source: { type: "string", enum: sourceEnum, default: "sahibinden" },
      title: { type: "string" },
      description: { type: "string", default: "" },
      priceTL: { type: ["number", "null"] },
      city: { type: ["string", "null"] },
      url: { type: "string", format: "uri" },
    },
  };

  return {
    openapi: "3.1.0",
    info: {
      title: "UcuzuBul Shopping Intelligence API",
      version: "0.3.0-rc.2",
      description:
        "AI-native Turkish secondhand marketplace search, defect detection, market valuation, risk assessment, and price tracking API. External marketplace content is sanitized and flagged as untrusted.",
      license: { name: "MIT" },
    },
    servers: [{ url: serverUrl }],
    components: {
      securitySchemes: {
        feedImportAuth: { type: "apiKey", in: "header", name: "X-Product-Feed-Import-Token" },
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description: "Optional API token configured via UCUZUBUL_API_TOKEN",
        },
      },
      schemas: {
        ListingInput: listingSchema,
      },
    },
    paths: {
      ...commercePaths,
      "/v1/products/official-offers": {
        post: {
          operationId: "searchOptInOfficialOffers",
          summary: "Private opt-in Best Buy or eBay search; disabled in keyless mode",
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  additionalProperties: false,
                  required: ["source", "query"],
                  properties: {
                    source: { enum: ["bestbuy_us", "ebay_us", "ebay_uk"] },
                    query: { type: "string", minLength: 2, maxLength: 96 },
                    limit: { type: "integer", minimum: 1, maximum: 20, default: 10 },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Direct source response; no inventory or checkout verification" },
            "401": { description: "Bearer token required" },
            "429": { description: "Busy" },
            "503": { description: "Provider not authorized, not configured, or unavailable" },
          },
        },
      },
      "/v1/product-feeds/import": {
        post: {
          operationId: "importAuthorizedProductFeed",
          summary: "Import product data without downloading external URLs",
          security: [{ bearerAuth: [], feedImportAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["format", "source", "text"],
                  properties: {
                    format: { enum: ["json", "csv", "xml", "rss"] },
                    source: { type: "string" },
                    text: { type: "string", maxLength: 180000 },
                  },
                },
              },
            },
          },
          responses: {
            "201": { description: "Imported feed summary; data is private and not verified" },
            "401": { description: "API authorization required" },
            "403": { description: "Separate import credential required" },
          },
        },
      },
      "/v1/product-feeds/forget": {
        post: {
          operationId: "forgetAuthorizedProductFeed",
          summary: "Remove a manually imported source, including its saved local records",
          security: [{ bearerAuth: [], feedImportAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["source"],
                  properties: { source: { type: "string", maxLength: 60 } },
                },
              },
            },
          },
          responses: {
            "200": { description: "Number of records deleted" },
            "401": { description: "API authorization required" },
            "403": { description: "Separate import credential required" },
          },
        },
      },

      "/v1/product-feeds/search": {
        get: {
          operationId: "searchAuthorizedProductFeeds",
          summary: "Search previously imported, unverified product offers",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "q", in: "query", required: true, schema: { type: "string" } },
            { name: "source", in: "query", schema: { type: "string" } },
            { name: "limit", in: "query", schema: { type: "integer" } },
          ],
          responses: {
            "200": {
              description: "Private records, with reported and import timestamps kept separate",
            },
            "401": { description: "Bearer token required" },
          },
        },
      },

      "/v1/products/fuel-prices": {
        post: {
          operationId: "getFrenchPostedFuelPrices",
          summary:
            "Retrieve French government station-reported fuel prices; not a stock or checkout check",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["postcode", "fuel"],
                  properties: {
                    postcode: { type: "string", pattern: "^[0-9]{5}$" },
                    fuel: {
                      type: "string",
                      enum: ["gazole", "sp95", "sp98", "e10", "e85", "gplc"],
                    },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Published prices in EUR per litre" },
            "503": { description: "Official provider unavailable" },
          },
        },
      },
      "/v1/products/observed-prices": {
        post: {
          operationId: "getObservedGroceryPrices",
          summary: "Fetch dated community observations, not current offers or inventory",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["barcode"],
                  properties: {
                    barcode: { type: "string", pattern: "^(?:[0-9]{8}|[0-9]{12,14})$" },
                    country: { type: "string", pattern: "^[A-Za-z]{2}$" },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Open Prices observations with attribution" },
            "503": { description: "Provider unavailable" },
          },
        },
      },
      "/v1/products/json-ld": {
        post: {
          operationId: "parseProvidedProductJsonLd",
          summary: "Extract explicit product fields from uploaded HTML text; no network requests",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["html"],
                  properties: { html: { type: "string", maxLength: 240000 } },
                },
              },
            },
          },
          responses: {
            "200": { description: "Products and declared offers, not verified inventory" },
          },
        },
      },
      "/v1/listings/local-ai": {
        post: {
          operationId: "interpretListingLocally",
          summary: "Optional loopback Gemma interpretation of supplied title and description",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["title", "description", "target"],
                  properties: {
                    title: { type: "string", maxLength: 300 },
                    description: { type: "string", maxLength: 1200 },
                    target: { type: "string", enum: ["tr", "en"] },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Unverified local AI interpretation" },
            "503": { description: "Local model unavailable or disabled" },
          },
        },
      },
      "/health": {
        get: {
          operationId: "getHealth",
          summary: "Service health and cache telemetry",
          responses: { "200": { description: "Healthy response" } },
        },
      },
      "/v1/search": {
        post: {
          operationId: "searchProducts",
          summary: "Search regional secondhand marketplaces",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["query"],
                  properties: {
                    query: { type: "string", minLength: 2, maxLength: 120 },
                    country: {
                      type: "string",
                      enum: ["TR", "DE", "FR", "ES", "IT", "NL", "GB", "US"],
                      default: "TR",
                    },
                    sources: { type: "array", items: { type: "string", enum: sourceEnum } },
                    mode: { type: "string", enum: ["safe", "all"], default: "safe" },
                    minPriceTL: { type: "number" },
                    maxPriceTL: { type: "number" },
                    city: { type: "string" },
                    maxApiCalls: { type: "integer", minimum: 0, maximum: 32 },
                    limitPerSource: { type: "integer", minimum: 3, maximum: 50, default: 15 },
                    verifyFreshness: { type: "boolean", default: false },
                    useCache: { type: "boolean", default: true },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Search results with market stats and telemetry" } },
        },
      },
      "/v1/compare": {
        post: {
          operationId: "comparePrices",
          summary: "Compare prices across marketplaces",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["query"],
                  properties: {
                    query: { type: "string", minLength: 2, maxLength: 120 },
                    sources: { type: "array", items: { type: "string", enum: sourceEnum } },
                    maxApiCalls: { type: "integer", minimum: 0, maximum: 32 },
                    limitPerSource: { type: "integer", minimum: 3, maximum: 40, default: 15 },
                    useCache: { type: "boolean", default: true },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Cross-marketplace price comparison" } },
        },
      },
      "/v1/listings/analyze": {
        post: {
          operationId: "analyzeListing",
          summary: "Analyze a listing URL or text for price, defects, freshness, and risk",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    url: { type: "string", format: "uri" },
                    source: { type: "string", enum: sourceEnum },
                    title: { type: "string" },
                    description: { type: "string" },
                    priceTL: { type: ["number", "null"] },
                    city: { type: ["string", "null"] },
                    query: { type: "string" },
                    verifyAvailability: { type: "boolean", default: false },
                    compareToMarket: { type: "boolean", default: false },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Detailed listing intelligence report" } },
        },
      },
      "/v1/defects/detect": {
        post: {
          operationId: "detectDefects",
          summary: "Run negation-aware Turkish defect and condition detection",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["text"],
                  properties: { text: { type: "string", minLength: 2, maxLength: 5000 } },
                },
              },
            },
          },
          responses: { "200": { description: "Defect analysis result" } },
        },
      },
      "/v1/market-value": {
        post: {
          operationId: "estimateMarketValue",
          summary: "Estimate IQR-filtered fair market value in TRY",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["query"],
                  properties: {
                    query: { type: "string", minLength: 2, maxLength: 120 },
                    sources: { type: "array", items: { type: "string", enum: sourceEnum } },
                    listings: {
                      type: "array",
                      items: { $ref: "#/components/schemas/ListingInput" },
                    },
                    includeDefective: { type: "boolean", default: false },
                    limitPerSource: { type: "integer", minimum: 3, maximum: 40, default: 15 },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Market value estimate" } },
        },
      },
      "/v1/deal-score": {
        post: {
          operationId: "calculateDealScore",
          summary: "Calculate deal attractiveness score (0-100)",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["listing"],
                  properties: {
                    listing: { $ref: "#/components/schemas/ListingInput" },
                    query: { type: "string" },
                    benchmarkListings: {
                      type: "array",
                      items: { $ref: "#/components/schemas/ListingInput" },
                    },
                    sources: { type: "array", items: { type: "string", enum: sourceEnum } },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Deal score and risk breakdown" } },
        },
      },
      "/v1/risk/assess": {
        post: {
          operationId: "assessListingRisk",
          summary: "Assess listing fraud, defect, and anomaly risk",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["listing"],
                  properties: {
                    listing: { $ref: "#/components/schemas/ListingInput" },
                    query: { type: "string" },
                    benchmarkListings: {
                      type: "array",
                      items: { $ref: "#/components/schemas/ListingInput" },
                    },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Listing risk assessment" } },
        },
      },
      "/v1/alternatives": {
        post: {
          operationId: "findAlternatives",
          summary: "Find cleaner, safer, or cheaper alternative listings",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["query"],
                  properties: {
                    query: { type: "string", minLength: 2, maxLength: 120 },
                    sources: { type: "array", items: { type: "string", enum: sourceEnum } },
                    excludeSources: { type: "array", items: { type: "string", enum: sourceEnum } },
                    targetUrl: { type: "string", format: "uri" },
                    maxPriceTL: { type: "number" },
                    preferredCity: { type: "string" },
                    limit: { type: "integer", minimum: 1, maximum: 20, default: 5 },
                    listings: {
                      type: "array",
                      items: { $ref: "#/components/schemas/ListingInput" },
                    },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Ranked clean alternatives" } },
        },
      },
      "/v1/tracker": {
        get: {
          operationId: "listWatches",
          summary: "List all watched product price trackers",
          responses: { "200": { description: "List of watched items" } },
        },
        post: {
          operationId: "trackPrice",
          summary: "Create, check, view history, or remove a price watch",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["action"],
                  properties: {
                    action: {
                      type: "string",
                      enum: ["watch", "check", "list", "history", "remove"],
                    },
                    idOrQuery: { type: "string" },
                    query: { type: "string" },
                    sources: { type: "array", items: { type: "string", enum: sourceEnum } },
                    targetPriceTL: { type: ["number", "null"] },
                    city: { type: ["string", "null"] },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Tracker operation result" } },
        },
      },
    },
  };
}
