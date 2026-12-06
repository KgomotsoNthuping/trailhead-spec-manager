import assert from "node:assert/strict";
import test from "node:test";
import { readWeight, summarizeProduct } from "../app/lib/product-specs.ts";
import {
  dashboardUrl,
  pageUrl,
  pickProductUrl,
  productGid,
  productUrl,
  readPagination,
} from "../app/lib/product-navigation.ts";
import {
  getProductSpecs,
  listProductSpecs,
  ProductDataError,
  PRODUCT_PAGE_QUERY,
  PRODUCT_SPEC_QUERY,
} from "../app/models/product-specs.server.ts";

const field = (type, value) => ({ type, value });
const product = (id = 1) => ({
  id: `gid://shopify/Product/${id}`,
  title: `Product ${String(id).padStart(2, "0")}`,
  weight: field("weight", '{"value":1.6,"unit":"kilograms"}'),
  waterproofRating: field("single_line_text_field", "Water-resistant"),
  materials: field("list.single_line_text_field", '["Nylon","Mesh"]'),
});
const pageInfo = {
  hasNextPage: false,
  hasPreviousPage: false,
  startCursor: null,
  endCursor: null,
};

test("a populated product has readable specifications and is complete", () => {
  const result = summarizeProduct(product());
  assert.equal(result.weight, "1.6 kg");
  assert.equal(result.waterproofRating, "Water-resistant");
  assert.deepEqual(result.materials, ["Nylon", "Mesh"]);
  assert.equal(result.complete, true);
  assert.deepEqual(result.missingSpecs, []);
});

test("empty and partial products use the same blank-field rules as the theme", () => {
  const result = summarizeProduct({
    ...product(),
    weight: null,
    waterproofRating: field("single_line_text_field", "   "),
    materials: field("list.single_line_text_field", '[" ",""]'),
  });
  assert.deepEqual(result.missingSpecs, [
    "Weight",
    "Waterproof rating",
    "Materials",
  ]);
  assert.equal(result.complete, false);
  assert.deepEqual(
    summarizeProduct({ ...product(), materials: null }).missingSpecs,
    ["Materials"],
  );
});

test("legacy zero weight remains present while malformed or wrong types stay absent", () => {
  assert.equal(
    readWeight(field("weight", '{"value":0,"unit":"grams"}')),
    "0 g",
  );
  assert.equal(
    summarizeProduct({
      ...product(),
      weight: field("weight", '{"value":0,"unit":"grams"}'),
    }).complete,
    true,
  );
  for (const value of [
    null,
    field("single_line_text_field", "420"),
    field("weight", "broken"),
    field("weight", '{"value":"420","unit":"grams"}'),
    field("weight", '{"value":1,"unit":"stones"}'),
  ]) {
    assert.equal(readWeight(value), null);
  }
});

test("materials discard blank rows and tolerate malformed legacy lists", () => {
  assert.deepEqual(
    summarizeProduct({
      ...product(),
      materials: field(
        "list.single_line_text_field",
        '[" Nylon ","",4,"Mesh"]',
      ),
    }).materials,
    ["Nylon", "Mesh"],
  );
  for (const value of ["broken", "{}", '"Nylon"', "[]"]) {
    assert.equal(
      summarizeProduct({
        ...product(),
        materials: field("list.single_line_text_field", value),
      }).complete,
      false,
    );
  }
});

test("pagination sends ten products with the correct direction", () => {
  assert.deepEqual(readPagination(new URLSearchParams()), {
    first: 10,
    after: null,
    last: null,
    before: null,
  });
  assert.deepEqual(readPagination(new URLSearchParams("after=opaque%3D%3D")), {
    first: 10,
    after: "opaque==",
    last: null,
    before: null,
  });
  assert.deepEqual(readPagination(new URLSearchParams("before=opaque")), {
    first: null,
    after: null,
    last: 10,
    before: "opaque",
  });
});

test("ambiguous, empty, repeated and oversized cursors are refused", () => {
  for (const query of [
    "after=a&before=b",
    "after=",
    "before=",
    "after=a&after=b",
    "before=a&before=b",
    "after=has%20space",
    `after=${"a".repeat(2049)}`,
  ]) {
    assert.throws(() => readPagination(new URLSearchParams(query)));
  }
});

test("navigation preserves the page and embedded context without copying authentication tokens", () => {
  const search =
    "?shop=fixture.myshopify.com&host=fixture&embedded=1&after=old&id_token=private&hmac=private";
  const next = new URL(
    pageUrl(search, "before", "new=="),
    "https://fixture.test",
  );
  assert.equal(next.pathname, "/app");
  assert.equal(next.searchParams.get("before"), "new==");
  assert.equal(next.searchParams.has("after"), false);
  assert.equal(next.searchParams.get("host"), "fixture");
  assert.equal(next.searchParams.has("id_token"), false);
  assert.equal(next.searchParams.has("hmac"), false);
  assert.equal(
    new URL(dashboardUrl(search), "https://fixture.test").searchParams.get(
      "after",
    ),
    "old",
  );
});

test("product identifiers stay precise and other resource types cannot become product links", () => {
  const id = "9007199254740993";
  assert.equal(productGid(id), `gid://shopify/Product/${id}`);
  assert.equal(
    productUrl(`gid://shopify/Product/${id}`, ""),
    `/app/products/${id}`,
  );
  for (const value of [
    undefined,
    "0",
    "-1",
    "01",
    "1e3",
    "1/2",
    "123456789012345678901",
  ])
    assert.equal(productGid(value), null);
  assert.equal(productUrl("gid://shopify/ProductVariant/1", ""), null);
});

test("picker cancellation and an empty selection produce no navigation target", async () => {
  assert.equal(
    await pickProductUrl(async () => undefined, "?after=unchanged"),
    null,
  );
  assert.equal(await pickProductUrl(async () => [], ""), null);
  assert.equal(
    await pickProductUrl(
      async () => [{ id: "gid://shopify/Product/7" }],
      "?after=page",
    ),
    "/app/products/7?after=page",
  );
  await assert.rejects(
    pickProductUrl(async () => [{ id: "gid://shopify/Collection/7" }], ""),
  );
});

test("a thirty-product fixture pages forward to three and backwards without gaps", async () => {
  const all = Array.from({ length: 30 }, (_, index) => product(index + 1));
  const calls = [];
  const admin = {
    graphql: async (query, { variables }) => {
      calls.push({ query, variables });
      const start = variables.before
        ? Number(variables.before.split(":")[1]) - variables.last
        : variables.after
          ? Number(variables.after.split(":")[1]) + 1
          : 0;
      const nodes = all.slice(start, start + 10);
      return {
        json: async () => ({
          data: {
            products: {
              nodes,
              pageInfo: {
                hasNextPage: start + nodes.length < all.length,
                hasPreviousPage: start > 0,
                startCursor: `cursor:${start}`,
                endCursor: `cursor:${start + nodes.length - 1}`,
              },
            },
          },
        }),
      };
    },
  };
  const first = await listProductSpecs(
    admin,
    readPagination(new URLSearchParams()),
  );
  const second = await listProductSpecs(
    admin,
    readPagination(new URLSearchParams({ after: first.pageInfo.endCursor })),
  );
  const third = await listProductSpecs(
    admin,
    readPagination(new URLSearchParams({ after: second.pageInfo.endCursor })),
  );
  const backTwo = await listProductSpecs(
    admin,
    readPagination(new URLSearchParams({ before: third.pageInfo.startCursor })),
  );
  const backOne = await listProductSpecs(
    admin,
    readPagination(
      new URLSearchParams({ before: backTwo.pageInfo.startCursor }),
    ),
  );
  assert.deepEqual(
    [...first.products, ...second.products, ...third.products].map(
      (item) => item.id,
    ),
    all.map((item) => item.id),
  );
  assert.deepEqual(backOne.products, first.products);
  assert.deepEqual(backTwo.products, second.products);
  assert.equal(third.pageInfo.hasNextPage, false);
  assert.equal(backOne.pageInfo.hasPreviousPage, false);
  assert.ok(
    calls.every(
      (call) =>
        call.query === PRODUCT_PAGE_QUERY &&
        (call.variables.first === 10 || call.variables.last === 10),
    ),
  );
});

test("empty catalogues and deleted products are normal data results", async () => {
  const empty = {
    graphql: async () => ({
      json: async () => ({ data: { products: { nodes: [], pageInfo } } }),
    }),
  };
  assert.deepEqual(
    (await listProductSpecs(empty, readPagination(new URLSearchParams())))
      .products,
    [],
  );
  const missing = {
    graphql: async () => ({ json: async () => ({ data: { product: null } }) }),
  };
  assert.equal(
    (await getProductSpecs(missing, "gid://shopify/Product/1")).product,
    null,
  );
});

test("detail reads use a Product GID variable and preserve response cost metadata", async (t) => {
  t.mock.method(console, "info", () => {});
  const admin = {
    graphql: async (query, options) => {
      assert.equal(query, PRODUCT_SPEC_QUERY);
      assert.deepEqual(options.variables, { id: "gid://shopify/Product/1" });
      return {
        json: async () => ({
          data: { product: product() },
          extensions: {
            cost: {
              requestedQueryCost: 8,
              actualQueryCost: 5,
              throttleStatus: { currentlyAvailable: 995, restoreRate: 50 },
            },
          },
        }),
      };
    },
  };
  const result = await getProductSpecs(admin, "gid://shopify/Product/1");
  assert.deepEqual(result.cost, {
    requested: 8,
    actual: 5,
    available: 995,
    restoreRate: 50,
  });
});

test("GraphQL errors refuse partial data instead of showing an incomplete success", async (t) => {
  t.mock.method(console, "error", () => {});
  const admin = {
    graphql: async () => ({
      json: async () => ({
        data: { product: product() },
        errors: [{ message: "Fixture misspelled field" }],
      }),
    }),
  };
  await assert.rejects(
    getProductSpecs(admin, "gid://shopify/Product/1"),
    ProductDataError,
  );
});

test("transport failures get a safe error while authentication responses pass through", async (t) => {
  t.mock.method(console, "error", () => {});
  const failed = {
    graphql: async () => {
      throw new Error("Fixture transport error");
    },
  };
  await assert.rejects(
    getProductSpecs(failed, "gid://shopify/Product/1"),
    (error) =>
      error instanceof ProductDataError && !error.message.includes("Fixture"),
  );
  const response = new Response(null, {
    status: 302,
    headers: { Location: "/auth/login" },
  });
  const auth = {
    graphql: async () => {
      throw response;
    },
  };
  await assert.rejects(
    getProductSpecs(auth, "gid://shopify/Product/1"),
    (error) => error === response,
  );
});

test("incomplete and oversized API responses fail visibly", async (t) => {
  t.mock.method(console, "error", () => {});
  for (const body of [
    null,
    {},
    { data: {} },
    { data: { products: { nodes: [null], pageInfo } } },
    {
      data: {
        products: {
          nodes: Array.from({ length: 11 }, () => product()),
          pageInfo,
        },
      },
    },
  ]) {
    const admin = { graphql: async () => ({ json: async () => body }) };
    await assert.rejects(
      listProductSpecs(admin, readPagination(new URLSearchParams())),
      ProductDataError,
    );
  }
});
