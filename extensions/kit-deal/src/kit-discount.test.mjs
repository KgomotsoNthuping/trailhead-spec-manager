import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cartLinesDiscountsGenerateRun } from "./cart_lines_discounts_generate_run.js";

const read = (file) =>
  JSON.parse(
    readFileSync(new URL(`../fixtures/${file}`, import.meta.url), "utf8"),
  );
const cases = read("kit-cases.json");
const valid = () => read("kit.valid.json");

function run(input) {
  const logs = [];
  const original = console.error;
  console.error = (message) => logs.push(message);
  try {
    return { output: cartLinesDiscountsGenerateRun(input), logs };
  } finally {
    console.error = original;
  }
}

for (const item of cases) {
  test(`kit fixture: ${item.name}`, () => {
    assert.deepEqual(run(item.input).output, item.expected);
  });
}

test("quantities never influence kind counting or limit the targeted line units", () => {
  const input = valid();
  for (const line of input.cart.lines) {
    Object.defineProperty(line, "quantity", {
      get() {
        throw new Error("Quantity must not be read for kinds");
      },
    });
  }
  const { output } = run(input);
  const operation = output.operations[0].productDiscountsAdd;
  assert.equal(operation.candidates[0].value.percentage.value, 10);
  assert.ok(
    operation.candidates[0].targets.every(
      (target) => !("quantity" in target.cartLine),
    ),
  );
  const oneKind = read("kit.none.json");
  oneKind.cart.lines[0].quantity = 500;
  assert.deepEqual(run(oneKind).output, { operations: [] });
});

test("one candidate applies the same tier to all eligible lines and excludes the accessory", () => {
  const input = valid();
  const output = run(input).output;
  assert.equal(output.operations.length, 1);
  const operation = output.operations[0].productDiscountsAdd;
  assert.equal(operation.selectionStrategy, "FIRST");
  assert.equal(operation.candidates.length, 1);
  const candidate = operation.candidates[0];
  assert.equal(candidate.targets.length, 3);
  assert.equal(
    candidate.targets.some(
      (target) => target.cartLine.id === input.cart.lines[3].id,
    ),
    false,
  );
  assert.equal(candidate.message, "Kit Deal: 10% off main gear (3+ kinds)");
});

test("line order does not change the tier or set of discounted lines", () => {
  const input = valid();
  const first =
    run(input).output.operations[0].productDiscountsAdd.candidates[0];
  input.cart.lines.reverse();
  const second =
    run(input).output.operations[0].productDiscountsAdd.candidates[0];
  assert.deepEqual(second.value, first.value);
  assert.equal(second.message, first.message);
  const ids = (candidate) =>
    candidate.targets.map((target) => target.cartLine.id).sort();
  assert.deepEqual(ids(first), ids(second));
});

test("a run does not mutate its input or retain another run's merchant settings", () => {
  const input = valid();
  const original = structuredClone(input);
  assert.equal(
    run(input).output.operations[0].productDiscountsAdd.candidates[0].value
      .percentage.value,
    10,
  );
  assert.deepEqual(input, original);
  input.discount.configuration.jsonValue.tiers[1].percentage = 15;
  assert.equal(
    run(input).output.operations[0].productDiscountsAdd.candidates[0].value
      .percentage.value,
    15,
  );
  assert.equal(
    run(original).output.operations[0].productDiscountsAdd.candidates[0].value
      .percentage.value,
    10,
  );
});

for (const [label, change] of [
  [
    "missing cart",
    (input) => {
      delete input.cart;
    },
  ],
  [
    "nonarray lines",
    (input) => {
      input.cart.lines = {};
    },
  ],
  [
    "null line",
    (input) => {
      input.cart.lines[0] = null;
    },
  ],
  [
    "missing merchandise",
    (input) => {
      delete input.cart.lines[0].merchandise;
    },
  ],
  [
    "missing variant product",
    (input) => {
      delete input.cart.lines[0].merchandise.product;
    },
  ],
  [
    "missing gift-card status",
    (input) => {
      delete input.cart.lines[0].merchandise.product.isGiftCard;
    },
  ],
  [
    "missing product type",
    (input) => {
      delete input.cart.lines[0].merchandise.product.productType;
    },
  ],
  [
    "duplicate line ID",
    (input) => {
      input.cart.lines[1].id = input.cart.lines[0].id;
    },
  ],
  [
    "wrong resource ID",
    (input) => {
      input.cart.lines[0].id = "gid://shopify/Product/1";
    },
  ],
  [
    "blank line ID",
    (input) => {
      input.cart.lines[0].id = "";
    },
  ],
]) {
  test(`malformed cart declines safely: ${label}`, () => {
    const input = valid();
    change(input);
    assert.doesNotThrow(() =>
      assert.deepEqual(run(input).output, { operations: [] }),
    );
  });
}

test("an unreadable cart declines normally instead of throwing", () => {
  const input = valid();
  Object.defineProperty(input, "cart", {
    get() {
      throw new Error("Unreadable cart");
    },
  });
  assert.doesNotThrow(() =>
    assert.deepEqual(run(input).output, { operations: [] }),
  );
});

test("configuration and tier logs together fit the budget and contain no product identifiers", () => {
  const input = valid();
  const config = input.discount.configuration.jsonValue;
  config.mainGearTypes = Array.from(
    { length: 32 },
    (_, index) => `${index}${"😀".repeat(78)}`,
  );
  config.tiers = config.mainGearTypes.map((_, index) => ({
    minimumKinds: index + 1,
    percentage: index + 1,
  }));
  config.shipping.maximumWeightKg = 1e305;
  input.cart.lines = config.mainGearTypes.map((type, index) => ({
    id: `gid://shopify/CartLine/${index + 1}`,
    merchandise: {
      __typename: "ProductVariant",
      product: { productType: type, isGiftCard: false },
    },
  }));
  const { output, logs } = run(input);
  assert.equal(
    output.operations[0].productDiscountsAdd.candidates[0].value.percentage
      .value,
    32,
  );
  assert.ok(Buffer.byteLength(logs.join("\n")) < 1024);
  assert.equal(logs.join("").includes("gid://"), false);
  assert.equal(logs.join("").includes("😀"), false);
  const decision = JSON.parse(logs[1]);
  assert.equal(decision.kinds, 32);
  assert.equal(decision.targetCount, 32);
  assert.equal(decision.applied, true);
});
