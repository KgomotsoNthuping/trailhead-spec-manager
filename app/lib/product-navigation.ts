export const PRODUCT_PAGE_SIZE = 10;

export type PageInfo = {
  hasNextPage: boolean;
  hasPreviousPage: boolean;
  startCursor: string | null;
  endCursor: string | null;
};

export function readPagination(params: URLSearchParams) {
  const after = params.get("after");
  const before = params.get("before");
  if (
    params.getAll("after").length > 1 ||
    params.getAll("before").length > 1 ||
    (params.has("after") && params.has("before"))
  )
    throw new Error("Choose one page direction at a time.");
  for (const cursor of [after, before]) {
    if (
      cursor !== null &&
      (cursor.length === 0 ||
        cursor.length > 2048 ||
        /[\s\p{Cc}]/u.test(cursor))
    ) {
      throw new Error("The page cursor is invalid. Return to the first page.");
    }
  }
  return before !== null
    ? { first: null, after: null, last: PRODUCT_PAGE_SIZE, before }
    : { first: PRODUCT_PAGE_SIZE, after, last: null, before: null };
}

function contextParams(search: string) {
  const original = new URLSearchParams(search);
  const clean = new URLSearchParams();
  for (const key of ["shop", "host", "embedded", "locale", "after", "before"]) {
    const value = original.get(key);
    if (value !== null) clean.set(key, value);
  }
  return clean;
}

function withSearch(path: string, params: URLSearchParams) {
  return params.size ? `${path}?${params.toString()}` : path;
}

export function dashboardUrl(search: string) {
  return withSearch("/app", contextParams(search));
}

export function pageUrl(
  search: string,
  direction: "after" | "before",
  cursor: string,
) {
  const params = contextParams(search);
  params.delete("after");
  params.delete("before");
  params.set(direction, cursor);
  return withSearch("/app", params);
}

export function productGid(id: string | undefined) {
  return id && /^[1-9]\d{0,19}$/.test(id)
    ? `gid://shopify/Product/${id}`
    : null;
}

export function productUrl(gid: string, search: string) {
  const match = /^gid:\/\/shopify\/Product\/([1-9]\d{0,19})$/.exec(gid);
  return match
    ? withSearch(`/app/products/${match[1]}`, contextParams(search))
    : null;
}

export async function pickProductUrl(
  picker: () => Promise<{ id: string }[] | undefined>,
  search: string,
) {
  const selection = await picker();
  if (!selection?.length) return null;
  const url = productUrl(selection[0].id, search);
  if (!url) throw new Error("The selected resource is not a product.");
  return url;
}
