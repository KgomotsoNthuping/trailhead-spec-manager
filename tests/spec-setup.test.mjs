import assert from "node:assert/strict";
import test from "node:test";
import starters from "../app/data/specification-definitions.json" with { type: "json" };
import {
  ensureSpecDefinitions,
  CREATE_SPEC_DEFINITION_MUTATION,
} from "../app/models/setup-spec-definitions.server.ts";
import {
  logDefinitionCost,
  SPEC_DEFINITIONS_QUERY,
} from "../app/models/spec-definitions.server.ts";
import { definitions, product } from "./spec-fixtures.mjs";

function materialize(definition, number = 1) {
  return {
    id: `gid://shopify/MetafieldDefinition/${number}`,
    namespace: definition.namespace,
    key: definition.key,
    type: { name: definition.type },
    validations: structuredClone(definition.validations),
    access: structuredClone(definition.access),
  };
}

function store(options = {}) {
  const state = structuredClone(
    options.initial ?? { weight: null, rating: null, materials: null },
  );
  const values = product();
  const calls = [];
  let reads = 0;
  let writes = 0;
  let nextId = 100;
  const admin = {
    graphql: async (query, request = {}) => {
      calls.push({ query, variables: structuredClone(request.variables) });
      if (query === SPEC_DEFINITIONS_QUERY) {
        reads += 1;
        if (options.readError?.(reads)) throw options.readError(reads);
        const snapshot = structuredClone(state);
        await Promise.resolve();
        return {
          json: async () => ({
            data: Object.fromEntries(
              Object.entries(snapshot).map(([field, value]) => [
                field,
                { nodes: value ? [value] : [] },
              ]),
            ),
          }),
        };
      }
      if (query !== CREATE_SPEC_DEFINITION_MUTATION)
        throw new Error(
          "Setup attempted an unexpected product or definition operation",
        );
      const definition = request.variables.definition;
      const starter = starters.find(
        (item) => item.definition.key === definition.key,
      );
      assert.ok(starter);
      await options.beforeCreate?.(starter.field, state, definition);
      if (options.throwOnCreate) throw options.throwOnCreate;
      if (options.topLevelError)
        return {
          json: async () => ({
            errors: [{ message: "Access denied for definition creation" }],
          }),
        };
      const forced = options.errors?.(starter.field, state);
      if (forced)
        return {
          json: async () => ({
            data: {
              metafieldDefinitionCreate: {
                createdDefinition: null,
                userErrors: forced,
              },
            },
          }),
        };
      if (state[starter.field] || options.unresolvedConflict)
        return {
          json: async () => ({
            data: {
              metafieldDefinitionCreate: {
                createdDefinition: null,
                userErrors: [
                  {
                    code: "TAKEN",
                    field: ["definition", "key"],
                    message: "Namespace and key are already taken",
                  },
                ],
              },
            },
          }),
        };
      state[starter.field] = materialize(definition, nextId++);
      writes += 1;
      const created = structuredClone(state[starter.field]);
      return {
        json: async () => ({
          data: {
            metafieldDefinitionCreate: {
              createdDefinition: options.unconfirmed
                ? null
                : { id: created.id },
              userErrors: [],
            },
          },
        }),
      };
    },
  };
  return {
    admin,
    state,
    values,
    calls,
    reads: () => reads,
    writes: () => writes,
    attempts: () =>
      calls.filter((call) => call.query === CREATE_SPEC_DEFINITION_MUTATION),
  };
}

test("a fresh store gets exactly the three shared product definitions and no values", async () => {
  const fixture = store();
  const beforeValues = structuredClone(fixture.values);
  const result = await ensureSpecDefinitions(fixture.admin);
  assert.equal(result.ready, true);
  assert.deepEqual(result.created, [
    "Weight",
    "Waterproof rating",
    "Materials",
  ]);
  assert.deepEqual(result.issues, []);
  assert.equal(fixture.writes(), 3);
  assert.deepEqual(fixture.values, beforeValues);
  for (const call of fixture.attempts()) {
    assert.equal(call.variables.definition.ownerType, "PRODUCT");
    assert.equal(call.variables.definition.namespace, "custom");
    assert.equal(call.variables.definition.access.storefront, "PUBLIC_READ");
    assert.equal("value" in call.variables.definition, false);
    assert.equal("admin" in call.variables.definition.access, false);
  }
  assert.ok(
    fixture.calls.every((call) =>
      [SPEC_DEFINITIONS_QUERY, CREATE_SPEC_DEFINITION_MUTATION].includes(
        call.query,
      ),
    ),
  );
});

test("a second completed setup reads settings without creating anything", async () => {
  const fixture = store();
  await ensureSpecDefinitions(fixture.admin);
  const snapshot = structuredClone(fixture.state);
  const attempts = fixture.attempts().length;
  const reads = fixture.reads();
  const second = await ensureSpecDefinitions(fixture.admin);
  assert.equal(second.ready, true);
  assert.deepEqual(second.created, []);
  assert.equal(fixture.attempts().length, attempts);
  assert.equal(fixture.reads(), reads + 1);
  assert.deepEqual(fixture.state, snapshot);
});

test("existing custom choices, names, limits and types are never overwritten", async () => {
  const existing = definitions();
  existing.rating.name = "Merchant's rating";
  existing.rating.validations[0].value = '["Custom weather grade"]';
  existing.weight.validations[1].value = '{"value":10,"unit":"kg"}';
  const fixture = store({ initial: existing });
  const result = await ensureSpecDefinitions(fixture.admin);
  assert.equal(result.ready, true);
  assert.equal(fixture.attempts().length, 0);
  assert.deepEqual(fixture.state, existing);
});

test("only a missing definition is created alongside existing merchant settings", async () => {
  const existing = definitions();
  existing.materials = null;
  const fixture = store({ initial: existing });
  const result = await ensureSpecDefinitions(fixture.admin);
  assert.equal(result.ready, true);
  assert.deepEqual(result.created, ["Materials"]);
  assert.equal(fixture.attempts().length, 1);
  assert.deepEqual(fixture.state.rating, existing.rating);
  assert.deepEqual(fixture.state.weight, existing.weight);
});

test("two simultaneous first loads create one set of definitions and both finish ready", async () => {
  const fixture = store();
  const [first, second] = await Promise.all([
    ensureSpecDefinitions(fixture.admin),
    ensureSpecDefinitions(fixture.admin),
  ]);
  assert.equal(first.ready, true);
  assert.equal(second.ready, true);
  assert.equal(fixture.writes(), 3);
  assert.equal(first.created.length + second.created.length, 3);
  assert.ok(fixture.attempts().length <= 6);
  assert.ok(Object.values(fixture.state).every(Boolean));
});

test("a duplicate response accepts a compatible definition created by another request", async () => {
  const initial = definitions();
  initial.rating = null;
  const fixture = store({
    initial,
    beforeCreate: (field, state, definition) => {
      state[field] = materialize(definition);
      state[field].validations = [
        { name: "choices", value: '["Partner choice"]' },
      ];
    },
  });
  const result = await ensureSpecDefinitions(fixture.admin);
  assert.equal(result.ready, true);
  assert.deepEqual(result.created, []);
  assert.equal(fixture.writes(), 0);
  assert.equal(fixture.attempts().length, 1);
  assert.equal(fixture.state.rating.validations[0].value, '["Partner choice"]');
});

test("incompatible existing or concurrently created definitions remain unchanged and block setup", async () => {
  const existing = definitions();
  existing.weight.type.name = "number_integer";
  const fixture = store({ initial: existing });
  const result = await ensureSpecDefinitions(fixture.admin);
  assert.equal(result.ready, false);
  assert.match(result.issues.join(" "), /incompatible/);
  assert.equal(fixture.attempts().length, 0);
  assert.deepEqual(fixture.state, existing);
  const initial = definitions();
  initial.rating = null;
  const race = store({
    initial,
    beforeCreate: (field, state, definition) => {
      state[field] = materialize(definition);
      state[field].access.storefront = "NONE";
    },
  });
  assert.equal((await ensureSpecDefinitions(race.admin)).ready, false);
  assert.equal(race.state.rating.access.storefront, "NONE");
});

test("unresolved duplicate errors stop after bounded attempts", async () => {
  const fixture = store({ unresolvedConflict: true });
  const result = await ensureSpecDefinitions(fixture.admin);
  assert.equal(result.ready, false);
  assert.equal(fixture.attempts().length, 3);
  assert.equal(fixture.writes(), 0);
  assert.match(result.issues.join(" "), /could not be found/);
});

test("permission failures become actionable setup issues without product writes", async (t) => {
  t.mock.method(console, "error", () => {});
  const fixture = store({ topLevelError: true });
  const result = await ensureSpecDefinitions(fixture.admin);
  assert.equal(result.ready, false);
  assert.match(result.issues.join(" "), /product permission/);
  assert.equal(fixture.writes(), 0);
});

test("an unsuccessful settings read never authorizes blind creation", async (t) => {
  t.mock.method(console, "error", () => {});
  const fixture = store({
    readError: () => new Error("Fixture definition read denied"),
  });
  const result = await ensureSpecDefinitions(fixture.admin);
  assert.equal(result.ready, false);
  assert.equal(fixture.attempts().length, 0);
});

test("a partial refusal preserves successful definitions for the next retry", async () => {
  let refuse = true;
  const fixture = store({
    errors: (field) =>
      field === "rating" && refuse
        ? [
            {
              code: "INVALID",
              field: ["definition", "validations"],
              message: "Fixture rating refusal",
            },
          ]
        : null,
  });
  const first = await ensureSpecDefinitions(fixture.admin);
  assert.equal(first.ready, false);
  assert.deepEqual(first.created, ["Weight", "Materials"]);
  assert.match(first.issues.join(" "), /Fixture rating refusal/);
  const weight = structuredClone(fixture.state.weight);
  refuse = false;
  const second = await ensureSpecDefinitions(fixture.admin);
  assert.equal(second.ready, true);
  assert.deepEqual(second.created, ["Waterproof rating"]);
  assert.deepEqual(fixture.state.weight, weight);
  assert.equal(fixture.writes(), 3);
});

test("unrelated validation errors are not swallowed alongside a duplicate error", async () => {
  const initial = definitions();
  initial.rating = null;
  const fixture = store({
    initial,
    beforeCreate: (field, state, definition) => {
      state[field] = materialize(definition);
    },
    errors: () => [
      {
        code: "TAKEN",
        field: ["definition", "key"],
        message: "Fixture duplicate",
      },
      {
        code: "INVALID",
        field: ["definition", "validations"],
        message: "Fixture invalid rule",
      },
    ],
  });
  const result = await ensureSpecDefinitions(fixture.admin);
  assert.equal(result.ready, false);
  assert.match(result.issues.join(" "), /Fixture invalid rule/);
});

test("unconfirmed creation can be recovered by a read-only retry", async (t) => {
  t.mock.method(console, "error", () => {});
  const fixture = store({ unconfirmed: true });
  assert.equal((await ensureSpecDefinitions(fixture.admin)).ready, false);
  assert.equal(fixture.writes(), 3);
  const attempts = fixture.attempts().length;
  assert.equal((await ensureSpecDefinitions(fixture.admin)).ready, true);
  assert.equal(fixture.attempts().length, attempts);
});

test("a failed final read leaves setup unconfirmed until a successful retry", async (t) => {
  t.mock.method(console, "error", () => {});
  const fixture = store({
    readError: (number) =>
      number === 2 ? new Error("Fixture final read failed") : null,
  });
  const first = await ensureSpecDefinitions(fixture.admin);
  assert.equal(first.ready, false);
  assert.equal(fixture.writes(), 3);
  assert.equal((await ensureSpecDefinitions(fixture.admin)).ready, true);
  assert.equal(fixture.writes(), 3);
});

test("authentication responses propagate instead of being turned into setup banners", async () => {
  const response = new Response(null, {
    status: 302,
    headers: { Location: "/auth/login" },
  });
  const fixture = store({ readError: () => response });
  await assert.rejects(
    ensureSpecDefinitions(fixture.admin),
    (error) => error === response,
  );
  const duringCreate = store({ throwOnCreate: response });
  await assert.rejects(
    ensureSpecDefinitions(duringCreate.admin),
    (error) => error === response,
  );
});

test("different shops keep their own rules and setup state", async () => {
  const merchant = definitions();
  const original = store({ initial: merchant });
  const fresh = store();
  assert.equal((await ensureSpecDefinitions(original.admin)).ready, true);
  assert.equal((await ensureSpecDefinitions(fresh.admin)).ready, true);
  assert.deepEqual(original.state, merchant);
  assert.equal(original.attempts().length, 0);
  assert.equal(fresh.writes(), 3);
  assert.notDeepEqual(
    fresh.state.rating.validations,
    original.state.rating.validations,
  );
});

test("cost logging reports returned numeric metadata without unrelated values", (t) => {
  const log = t.mock.method(console, "info", () => {});
  logDefinitionCost("Fixture", {
    cost: {
      requestedQueryCost: 7,
      actualQueryCost: 5,
      throttleStatus: { currentlyAvailable: 995, restoreRate: 50 },
      private: "must not be logged",
    },
  });
  assert.deepEqual(log.mock.calls[0].arguments[1], {
    requested: 7,
    actual: 5,
    available: 995,
    restoreRate: 50,
  });
  assert.equal(
    JSON.stringify(log.mock.calls[0].arguments).includes("must not be logged"),
    false,
  );
});
