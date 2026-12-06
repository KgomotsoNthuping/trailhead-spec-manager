import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { decodeSpecRules } from "../lib/spec-rules.ts";
import type { SpecDefinition, SpecDefinitions } from "../lib/spec-rules.ts";
import { ProductDataError } from "./product-specs.server.ts";

export const SPEC_DEFINITIONS_QUERY = `
  query ProductSpecificationDefinitions {
    weight: metafieldDefinitions(ownerType: PRODUCT, namespace: "custom", key: "weight", first: 1) {
      nodes { id namespace key type { name } validations { name value } access { storefront } }
    }
    rating: metafieldDefinitions(ownerType: PRODUCT, namespace: "custom", key: "waterproof_rating", first: 1) {
      nodes { id namespace key type { name } validations { name value } access { storefront } }
    }
    materials: metafieldDefinitions(ownerType: PRODUCT, namespace: "custom", key: "materials", first: 1) {
      nodes { id namespace key type { name } validations { name value } access { storefront } }
    }
  }
`;

function isDefinition(value: unknown): value is SpecDefinition {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<SpecDefinition>;
  return (
    typeof item.id === "string" &&
    typeof item.namespace === "string" &&
    typeof item.key === "string" &&
    typeof item.type?.name === "string" &&
    typeof item.access?.storefront === "string" &&
    Array.isArray(item.validations) &&
    item.validations.every(
      (rule) => typeof rule.name === "string" && typeof rule.value === "string",
    )
  );
}

export function logDefinitionCost(operation: string, extensions: unknown) {
  if (
    !extensions ||
    typeof extensions !== "object" ||
    !("cost" in extensions) ||
    !extensions.cost ||
    typeof extensions.cost !== "object"
  )
    return;
  const cost = extensions.cost as Record<string, unknown>;
  const throttle =
    cost.throttleStatus && typeof cost.throttleStatus === "object"
      ? (cost.throttleStatus as Record<string, unknown>)
      : {};
  const numberOrNull = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) ? value : null;
  console.info(`${operation} cost:`, {
    requested: numberOrNull(cost.requestedQueryCost),
    actual: numberOrNull(cost.actualQueryCost),
    available: numberOrNull(throttle.currentlyAvailable),
    restoreRate: numberOrNull(throttle.restoreRate),
  });
}

export async function readSpecDefinitions(admin: AdminApiContext) {
  let body: {
    data?: Record<keyof SpecDefinitions, { nodes: unknown[] }>;
    errors?: { message: string }[];
    extensions?: unknown;
  };
  try {
    const response = await admin.graphql(SPEC_DEFINITIONS_QUERY);
    body = await response.json();
  } catch (error) {
    if (error instanceof Response) throw error;
    console.error(
      "Specification definition query failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    throw new ProductDataError(
      "Product specification settings could not be loaded. Refresh and try again.",
    );
  }
  if (!body?.data || body.errors?.length) {
    console.error(
      "Specification definition query was refused:",
      body?.errors?.map((item) => item.message).join("; ") ?? "Missing data",
    );
    throw new ProductDataError(
      "Product specification settings are unavailable. Check the app's product permission.",
    );
  }
  logDefinitionCost("Specification definition read", body.extensions);
  const definitions: SpecDefinitions = {
    weight: null,
    rating: null,
    materials: null,
  };
  for (const key of ["weight", "rating", "materials"] as const) {
    const nodes = body.data[key]?.nodes;
    if (
      !Array.isArray(nodes) ||
      nodes.length > 1 ||
      (nodes.length && !isDefinition(nodes[0]))
    ) {
      throw new ProductDataError(
        "Shopify returned unreadable product specification settings.",
      );
    }
    definitions[key] = nodes.length ? (nodes[0] as SpecDefinition) : null;
  }
  return { definitions, ...decodeSpecRules(definitions) };
}
