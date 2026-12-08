import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseConfiguration } from "./configuration.js";
import { configurationSummary, readRunContext } from "./run-context.js";
import { cartLinesDiscountsGenerateRun } from "./cart_lines_discounts_generate_run.js";
import { cartDeliveryOptionsDiscountsGenerateRun } from "./cart_delivery_options_discounts_generate_run.js";

const fixture = () =>
  JSON.parse(
    readFileSync(
      new URL("../fixtures/configuration.valid.json", import.meta.url),
      "utf8",
    ),
  );
const input = (value = fixture(), classes = ["PRODUCT", "SHIPPING"]) => ({
  discount: { discountClasses: classes, configuration: { jsonValue: value } },
});

for (const [label, run, requiredClass] of [
  ["product target", cartLinesDiscountsGenerateRun, "PRODUCT"],
  ["shipping target", cartDeliveryOptionsDiscountsGenerateRun, "SHIPPING"],
]) {
  test(`${label} reads valid settings and emits no promotion at this checkpoint`, () => {
    const logs = [];
    const original = console.error;
    console.error = (message) => logs.push(message);
    try {
      assert.deepEqual(run(input()), { operations: [] });
      assert.equal(logs.length, 1);
      const summary = JSON.parse(logs[0]);
      assert.equal(summary.valid, true);
      assert.deepEqual(summary.tiers, fixture().tiers);
    } finally {
      console.error = original;
    }
  });

  test(`${label} safely declines every required bad configuration`, () => {
    const values = [
      null,
      "not JSON",
      { ...fixture(), mainGearTypes: [] },
      { ...fixture(), extra: true },
    ];
    const percentage = fixture();
    percentage.tiers[1].percentage = 150;
    values.push(percentage);
    const weight = fixture();
    weight.shipping.maximumWeightKg = -10;
    values.push(weight);
    const logs = [];
    const original = console.error;
    console.error = (message) => logs.push(message);
    try {
      for (const value of values) {
        assert.doesNotThrow(() =>
          assert.deepEqual(run(input(value)), { operations: [] }),
        );
      }
      assert.equal(logs.length, values.length);
      assert.ok(logs.every((message) => JSON.parse(message).valid === false));
    } finally {
      console.error = original;
    }
  });

  test(`${label} honors its own class without leaking another class into activation`, () => {
    const enabled = readRunContext(
      input(fixture(), [requiredClass]),
      requiredClass,
    );
    assert.equal(enabled.enabled, true);
    const logs = [];
    const original = console.error;
    console.error = (message) => logs.push(message);
    try {
      assert.deepEqual(
        run(
          input(fixture(), [
            requiredClass === "PRODUCT" ? "SHIPPING" : "PRODUCT",
          ]),
        ),
        { operations: [] },
      );
      assert.equal(logs.length, 0);
    } finally {
      console.error = original;
    }
  });

  test(`${label} handles malformed top-level and missing metafield input`, () => {
    const original = console.error;
    console.error = () => {};
    try {
      for (const value of [
        undefined,
        null,
        [],
        1,
        "cart",
        {},
        { discount: null },
        { discount: { discountClasses: [requiredClass] } },
      ])
        assert.doesNotThrow(() =>
          assert.deepEqual(run(value), { operations: [] }),
        );
      const hostile = new Proxy(
        {},
        {
          get() {
            throw new Error("Unreadable input");
          },
        },
      );
      assert.doesNotThrow(() =>
        assert.deepEqual(run(hostile), { operations: [] }),
      );
    } finally {
      console.error = original;
    }
  });
}

test("configuration summaries stay below the log budget without buyer or type-name data", () => {
  const value = fixture();
  value.mainGearTypes = Array.from(
    { length: 32 },
    (_, index) => `${index}${"😀".repeat(78)}`,
  );
  value.tiers = Array.from({ length: 32 }, (_, index) => ({
    minimumKinds: index + 1,
    percentage: index + 1,
  }));
  value.shipping.maximumWeightKg = 1e305;
  const settings = parseConfiguration(value);
  assert.ok(settings);
  const summary = configurationSummary(settings);
  assert.ok(Buffer.byteLength(summary) < 1024);
  assert.equal(JSON.parse(summary).omittedTierCount, 28);
  assert.equal(summary.includes("😀"), false);
  assert.equal(summary.includes("customer"), false);
});
