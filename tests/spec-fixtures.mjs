import { PRODUCT_SPEC_QUERY } from "../app/models/product-specs.server.ts";
import { SPEC_DEFINITIONS_QUERY } from "../app/models/spec-definitions.server.ts";
import {
  SET_SPECIFICATIONS_MUTATION,
  DELETE_SPECIFICATIONS_MUTATION,
} from "../app/models/save-specs.server.ts";

export function definitions() {
  const item = (id, key, type, validations) => ({
    id: `gid://shopify/MetafieldDefinition/${id}`,
    namespace: "custom",
    key,
    type: { name: type },
    validations,
    access: { storefront: "PUBLIC_READ" },
  });
  return {
    weight: item(1, "weight", "weight", [
      { name: "min", value: '{"value":1,"unit":"g"}' },
      { name: "max", value: '{"value":25,"unit":"kg"}' },
    ]),
    rating: item(2, "waterproof_rating", "single_line_text_field", [
      { name: "choices", value: '["Dry","Rainproof"]' },
    ]),
    materials: item(3, "materials", "list.single_line_text_field", [
      { name: "list.min", value: "1" },
      { name: "list.max", value: "12" },
    ]),
  };
}

export function product() {
  return {
    id: "gid://shopify/Product/7",
    title: "Fixture jacket",
    weight: { type: "weight", value: '{"value":420,"unit":"grams"}' },
    waterproofRating: { type: "single_line_text_field", value: "Rainproof" },
    materials: { type: "list.single_line_text_field", value: '["Nylon"]' },
  };
}

export function input(overrides = {}) {
  return {
    weightValue: "420",
    weightUnit: "grams",
    waterproofRating: "Rainproof",
    materials: ["Nylon"],
    ...overrides,
  };
}

export function fakeSpecAdmin(options = {}) {
  let state =
    options.product === undefined
      ? product()
      : structuredClone(options.product);
  let reads = 0;
  const calls = [];
  const fields = {
    weight: "weight",
    waterproof_rating: "waterproofRating",
    materials: "materials",
  };
  const admin = {
    graphql: async (query, request = {}) => {
      calls.push({ query, variables: structuredClone(request.variables) });
      if (query === SPEC_DEFINITIONS_QUERY) {
        if (options.definitionError)
          throw new Error("Fixture settings failure");
        const settings =
          typeof options.definitions === "function"
            ? options.definitions()
            : (options.definitions ?? definitions());
        return {
          json: async () => ({
            data: Object.fromEntries(
              Object.entries(settings).map(([key, value]) => [
                key,
                { nodes: value ? [structuredClone(value)] : [] },
              ]),
            ),
          }),
        };
      }
      if (query === PRODUCT_SPEC_QUERY) {
        reads += 1;
        if (options.readbackFailure && reads > 1)
          throw new Error("Fixture readback failure");
        const returned =
          options.concurrentChange && reads > 1
            ? options.concurrentChange
            : state;
        return {
          json: async () => ({ data: { product: structuredClone(returned) } }),
        };
      }
      if (query === SET_SPECIFICATIONS_MUTATION) {
        if (!options.setErrors?.length) {
          for (const field of request.variables.metafields)
            state[fields[field.key]] = { type: field.type, value: field.value };
        }
        if (options.setTransportFailure)
          throw new Error("Fixture lost save response");
        return {
          json: async () => ({
            data: {
              metafieldsSet: {
                metafields: [],
                userErrors: options.setErrors ?? [],
              },
            },
          }),
        };
      }
      if (query === DELETE_SPECIFICATIONS_MUTATION) {
        if (!options.deleteErrors?.length)
          for (const field of request.variables.metafields)
            state[fields[field.key]] = null;
        return {
          json: async () => ({
            data: {
              metafieldsDelete: {
                deletedMetafields: [],
                userErrors: options.deleteErrors ?? [],
              },
            },
          }),
        };
      }
      throw new Error("Unexpected fixture operation");
    },
  };
  return {
    admin,
    calls,
    writes: () =>
      calls.filter((call) =>
        [SET_SPECIFICATIONS_MUTATION, DELETE_SPECIFICATIONS_MUTATION].includes(
          call.query,
        ),
      ),
    current: () => structuredClone(state),
  };
}
