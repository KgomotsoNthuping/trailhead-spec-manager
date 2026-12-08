import { configurationSummary, readRunContext } from "./run-context.js";
import {
  cartWeightInGrams,
  shippingTargets,
  subtotalInCents,
  withinWeightLimit,
} from "./shipping-rules.js";

export function cartDeliveryOptionsDiscountsGenerateRun(input) {
  const context = readRunContext(input, "SHIPPING");
  if (!context.enabled) return { operations: [] };
  console.error(configurationSummary(context.settings));
  if (!context.settings) return { operations: [] };
  try {
    const cart = input.cart;
    if (!cart || typeof cart !== "object" || Array.isArray(cart))
      return { operations: [] };
    const money = cart.cost?.subtotalAmount;
    if (!money || typeof money.currencyCode !== "string")
      return { operations: [] };
    const subtotalCents = subtotalInCents(money.amount);
    const weight = cartWeightInGrams(cart.lines);
    const targets = shippingTargets(cart.deliveryGroups);
    if (subtotalCents === null || !weight || !targets)
      return { operations: [] };
    const minimumCents = Math.round(
      context.settings.shipping.minimumSubtotal * 100,
    );
    const maximumGrams = context.settings.shipping.maximumWeightKg * 1000;
    const currencyMatches =
      money.currencyCode === context.settings.shipping.currencyCode;
    const meetsSubtotal = subtotalCents >= minimumCents;
    const weightQualifies =
      weight.physicalLines > 0 &&
      withinWeightLimit(weight.grams, maximumGrams, weight.physicalLines);
    const applied = Boolean(
      currencyMatches && meetsSubtotal && weightQualifies && targets.length,
    );
    console.error(
      JSON.stringify({
        event: "kit-deal-shipping",
        subtotalCents,
        minimumCents,
        totalGrams: weight.grams,
        maximumGrams,
        physicalLines: weight.physicalLines,
        currencyMatches,
        targetCount: targets.length,
        applied,
      }),
    );
    if (!applied) return { operations: [] };
    return {
      operations: [
        {
          deliveryDiscountsAdd: {
            candidates: [
              {
                message: "Kit Deal: free shipping",
                targets,
                value: { percentage: { value: 100 } },
              },
            ],
            selectionStrategy: "ALL",
          },
        },
      ],
    };
  } catch {
    return { operations: [] };
  }
}
