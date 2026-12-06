import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { isProductSpecRecord, summarizeProduct } from "../lib/product-specs.ts";
import type { ProductSpecRecord } from "../lib/product-specs.ts";
import type { readPagination, PageInfo } from "../lib/product-navigation.ts";
import { PRODUCT_PAGE_SIZE } from "../lib/product-navigation.ts";

export const PRODUCT_PAGE_QUERY = `
  query ProductSpecificationsPage($first: Int, $after: String, $last: Int, $before: String) {
    products(first: $first, after: $after, last: $last, before: $before, sortKey: TITLE) {
      nodes {
        id
        title
        weight: metafield(namespace: "custom", key: "weight") { type value }
        waterproofRating: metafield(namespace: "custom", key: "waterproof_rating") { type value }
        materials: metafield(namespace: "custom", key: "materials") { type value }
      }
      pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
    }
  }
`;

export const PRODUCT_SPEC_QUERY = `
  query ProductSpecifications($id: ID!) {
    product(id: $id) {
      id
      title
      weight: metafield(namespace: "custom", key: "weight") { type value }
      waterproofRating: metafield(namespace: "custom", key: "waterproof_rating") { type value }
      materials: metafield(namespace: "custom", key: "materials") { type value }
    }
  }
`;

export type QueryCost = {
  requested: number | null;
  actual: number | null;
  available: number | null;
  restoreRate: number | null;
};

type GraphqlResult<T> = {
  data?: T | null;
  errors?: { message: string }[];
  extensions?: {
    cost?: {
      requestedQueryCost?: number;
      actualQueryCost?: number;
      throttleStatus?: { currentlyAvailable?: number; restoreRate?: number };
    };
  };
};

export class ProductDataError extends Error {}

function readCost(
  extensions: GraphqlResult<unknown>["extensions"],
): QueryCost | null {
  const cost = extensions?.cost;
  if (!cost) return null;
  const numberOrNull = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) ? value : null;
  return {
    requested: numberOrNull(cost.requestedQueryCost),
    actual: numberOrNull(cost.actualQueryCost),
    available: numberOrNull(cost.throttleStatus?.currentlyAvailable),
    restoreRate: numberOrNull(cost.throttleStatus?.restoreRate),
  };
}

async function queryProducts<T>(
  admin: AdminApiContext,
  query: string,
  variables: Record<string, unknown>,
) {
  let result: GraphqlResult<T>;
  try {
    const response = await admin.graphql(query, { variables });
    result = (await response.json()) as GraphqlResult<T>;
  } catch (error) {
    if (error instanceof Response) throw error;
    console.error(
      "Shopify product query failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    throw new ProductDataError(
      "Products could not be loaded. Refresh the page and check the app's product permission if the problem continues.",
    );
  }
  if (!result || result.errors?.length || !result.data) {
    console.error(
      "Shopify product query was refused:",
      result?.errors?.map((error) => error.message).join("; ") ??
        "No data returned",
    );
    throw new ProductDataError(
      "Shopify could not return the product specifications. Refresh the page or ask the app administrator to check the server log.",
    );
  }
  const cost = readCost(result.extensions);
  if (cost) console.info("Product specifications query cost:", cost);
  return { data: result.data, cost };
}

export async function listProductSpecs(
  admin: AdminApiContext,
  pagination: ReturnType<typeof readPagination>,
) {
  const result = await queryProducts<{
    products: { nodes: ProductSpecRecord[]; pageInfo: PageInfo };
  }>(admin, PRODUCT_PAGE_QUERY, pagination);
  if (
    !result.data.products ||
    !Array.isArray(result.data.products.nodes) ||
    !isPageInfo(result.data.products.pageInfo) ||
    result.data.products.nodes.length > PRODUCT_PAGE_SIZE ||
    !result.data.products.nodes.every(isProductSpecRecord)
  ) {
    throw new ProductDataError(
      "Shopify returned an incomplete product page. Refresh the page to try again.",
    );
  }
  return {
    products: result.data.products.nodes.map(summarizeProduct),
    pageInfo: result.data.products.pageInfo,
    cost: result.cost,
  };
}

export async function getProductSpecRecord(admin: AdminApiContext, id: string) {
  const result = await queryProducts<{ product: ProductSpecRecord | null }>(
    admin,
    PRODUCT_SPEC_QUERY,
    { id },
  );
  if (
    result.data.product !== null &&
    (!isProductSpecRecord(result.data.product) || result.data.product.id !== id)
  )
    throw new ProductDataError(
      "Shopify returned an incomplete product response. Refresh the page to try again.",
    );
  return {
    product: result.data.product,
    cost: result.cost,
  };
}

export async function getProductSpecs(admin: AdminApiContext, id: string) {
  const result = await getProductSpecRecord(admin, id);
  return {
    ...result,
    product: result.product ? summarizeProduct(result.product) : null,
  };
}

function isPageInfo(value: unknown): value is PageInfo {
  if (!value || typeof value !== "object") return false;
  const page = value as Record<string, unknown>;
  return (
    typeof page.hasNextPage === "boolean" &&
    typeof page.hasPreviousPage === "boolean" &&
    (page.startCursor === null || typeof page.startCursor === "string") &&
    (page.endCursor === null || typeof page.endCursor === "string") &&
    (!page.hasNextPage || Boolean(page.endCursor)) &&
    (!page.hasPreviousPage || Boolean(page.startCursor))
  );
}
