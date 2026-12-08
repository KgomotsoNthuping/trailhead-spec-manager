import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cartDeliveryOptionsDiscountsGenerateRun } from "./cart_delivery_options_discounts_generate_run.js";

const read = (file) =>
  JSON.parse(
    readFileSync(new URL(`../fixtures/${file}`, import.meta.url), "utf8"),
  );
const valid = () => read("shipping.valid.json");

function run(input) {
  const logs = [];
  const original = console.error;
  console.error = (message) => logs.push(message);
  try {
    return { output: cartDeliveryOptionsDiscountsGenerateRun(input), logs };
  } finally {
    console.error = original;
  }
}

for (const item of read("shipping-cases.json")) {
  test(`shipping fixture: ${item.name}`, () =>
    assert.deepEqual(run(item.input).output, item.expected));
}

for (const [label, change] of [
  [
    "numeric amount instead of text",
    (input) => {
      input.cart.cost.subtotalAmount.amount = 2500;
    },
  ],
  [
    "missing amount",
    (input) => {
      delete input.cart.cost.subtotalAmount.amount;
    },
  ],
  [
    "unreadable amount",
    (input) => {
      input.cart.cost.subtotalAmount.amount = "ten";
    },
  ],
  [
    "hexadecimal amount",
    (input) => {
      input.cart.cost.subtotalAmount.amount = "0x1000";
    },
  ],
  [
    "exponent amount",
    (input) => {
      input.cart.cost.subtotalAmount.amount = "3e3";
    },
  ],
  [
    "negative amount",
    (input) => {
      input.cart.cost.subtotalAmount.amount = "-2500.00";
    },
  ],
  [
    "unsafe cent amount",
    (input) => {
      input.cart.cost.subtotalAmount.amount = "9007199254740991.00";
    },
  ],
  [
    "missing currency",
    (input) => {
      delete input.cart.cost.subtotalAmount.currencyCode;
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
    "text quantity",
    (input) => {
      input.cart.lines[0].quantity = "1";
    },
  ],
  [
    "fractional quantity",
    (input) => {
      input.cart.lines[0].quantity = 1.5;
    },
  ],
  [
    "zero quantity",
    (input) => {
      input.cart.lines[0].quantity = 0;
    },
  ],
  [
    "negative quantity",
    (input) => {
      input.cart.lines[0].quantity = -1;
    },
  ],
  [
    "unsafe quantity",
    (input) => {
      input.cart.lines[0].quantity = Number.MAX_SAFE_INTEGER + 1;
    },
  ],
  [
    "missing shipping flag",
    (input) => {
      delete input.cart.lines[0].merchandise.requiresShipping;
    },
  ],
  [
    "text shipping flag",
    (input) => {
      input.cart.lines[0].merchandise.requiresShipping = "false";
    },
  ],
  [
    "unknown weight unit",
    (input) => {
      input.cart.lines[0].merchandise.weightUnit = "STONES";
    },
  ],
  [
    "prototype-like unit",
    (input) => {
      input.cart.lines[0].merchandise.weightUnit = "toString";
    },
  ],
  [
    "text physical weight",
    (input) => {
      input.cart.lines[0].merchandise.weight = "5000";
    },
  ],
  [
    "nonfinite physical weight",
    (input) => {
      input.cart.lines[0].merchandise.weight = Infinity;
    },
  ],
  [
    "overflowing converted mass",
    (input) => {
      input.cart.lines[0].merchandise.weight = Number.MAX_VALUE;
      input.cart.lines[0].merchandise.weightUnit = "KILOGRAMS";
    },
  ],
  [
    "missing delivery groups",
    (input) => {
      delete input.cart.deliveryGroups;
    },
  ],
  [
    "missing delivery options",
    (input) => {
      input.cart.deliveryGroups[0] = {};
    },
  ],
  [
    "missing option handle",
    (input) => {
      delete input.cart.deliveryGroups[0].deliveryOptions[0].handle;
    },
  ],
  [
    "blank option handle",
    (input) => {
      input.cart.deliveryGroups[0].deliveryOptions[0].handle = " ";
    },
  ],
  [
    "missing delivery method",
    (input) => {
      delete input.cart.deliveryGroups[0].deliveryOptions[0].deliveryMethodType;
    },
  ],
]) {
  test(`shipping refuses malformed data: ${label}`, () => {
    const input = valid();
    change(input);
    assert.doesNotThrow(() =>
      assert.deepEqual(run(input).output, { operations: [] }),
    );
  });
}

test("nonshippable variants do not read weight or unit values", () => {
  const input = valid();
  const digital = { __typename: "ProductVariant", requiresShipping: false };
  Object.defineProperty(digital, "weight", {
    get() {
      throw new Error("No physical weight");
    },
  });
  Object.defineProperty(digital, "weightUnit", {
    get() {
      throw new Error("No physical unit");
    },
  });
  input.cart.lines.push({ quantity: 3, merchandise: digital });
  assert.deepEqual(run(input).output, read("shipping.valid.expected.json"));
});

test("equivalent weights produce the same eligibility in every supported unit", () => {
  for (const [unit, factor] of [
    ["GRAMS", 1],
    ["KILOGRAMS", 1000],
    ["OUNCES", 28.349523125],
    ["POUNDS", 453.59237],
  ]) {
    const input = valid();
    input.cart.lines[0].merchandise.weightUnit = unit;
    input.cart.lines[0].merchandise.weight = 10000 / factor;
    assert.deepEqual(
      run(input).output,
      read("shipping.valid.expected.json"),
      unit,
    );
    input.cart.lines[0].merchandise.weight = 11000 / factor;
    assert.deepEqual(run(input).output, { operations: [] }, unit);
  }
});

test("whole-cart physical weight gates every group consistently", () => {
  const input = valid();
  input.cart.deliveryGroups.push({
    deliveryOptions: [
      { handle: "second-courier", deliveryMethodType: "SHIPPING" },
    ],
  });
  input.cart.lines[0].merchandise.weight = 6000;
  input.cart.lines.push({
    quantity: 1,
    merchandise: {
      __typename: "ProductVariant",
      requiresShipping: true,
      weight: 5000,
      weightUnit: "GRAMS",
    },
  });
  assert.deepEqual(run(input).output, { operations: [] });
});

test("input order and merchant settings do not leak into later runs", () => {
  const input = valid();
  const original = structuredClone(input);
  assert.deepEqual(run(input).output, read("shipping.valid.expected.json"));
  assert.deepEqual(input, original);
  input.discount.configuration.jsonValue.shipping.maximumWeightKg = 1;
  assert.deepEqual(run(input).output, { operations: [] });
  assert.deepEqual(run(original).output, read("shipping.valid.expected.json"));
});

test("an unreadable cart returns normally without a discount", () => {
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

test("configuration and shipping decision logs fit the budget without option identifiers", () => {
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
  const { output, logs } = run(input);
  assert.deepEqual(output, read("shipping.valid.expected.json"));
  assert.ok(Buffer.byteLength(logs.join("\n")) < 1024);
  assert.equal(logs.join("").includes("😀"), false);
  assert.equal(logs.join("").includes('"ship"'), false);
  const decision = JSON.parse(logs[1]);
  assert.equal(decision.subtotalCents, 250000);
  assert.equal(decision.totalGrams, 5000);
  assert.equal(decision.applied, true);
});
