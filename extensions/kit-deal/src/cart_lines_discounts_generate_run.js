import { configurationSummary, readRunContext } from "./run-context.js";

export function cartLinesDiscountsGenerateRun(input) {
  const context = readRunContext(input, "PRODUCT");
  if (!context.enabled) return { operations: [] };
  console.error(configurationSummary(context.settings));
  if (!context.settings) return { operations: [] };
  try {
    const lines = input.cart?.lines;
    if (!Array.isArray(lines) || lines.length === 0) return { operations: [] };
    const eligibleTypes = new Set(context.settings.mainGearTypes);
    const kinds = new Set();
    const lineIds = new Set();
    const targets = [];
    const prefix = "gid://shopify/CartLine/";
    for (const line of lines) {
      if (
        !line ||
        typeof line !== "object" ||
        Array.isArray(line) ||
        typeof line.id !== "string" ||
        !line.id.startsWith(prefix) ||
        line.id.length <= prefix.length ||
        /\s/.test(line.id) ||
        lineIds.has(line.id)
      )
        return { operations: [] };
      lineIds.add(line.id);
      const variant = line.merchandise;
      if (
        !variant ||
        typeof variant !== "object" ||
        Array.isArray(variant) ||
        typeof variant.__typename !== "string" ||
        !variant.__typename
      )
        return { operations: [] };
      if (variant.__typename !== "ProductVariant") continue;
      const product = variant.product;
      if (
        !product ||
        typeof product !== "object" ||
        Array.isArray(product) ||
        typeof product.isGiftCard !== "boolean"
      )
        return { operations: [] };
      if (product.isGiftCard) continue;
      if (
        product.productType !== null &&
        typeof product.productType !== "string"
      )
        return { operations: [] };
      if (!eligibleTypes.has(product.productType)) continue;
      kinds.add(product.productType);
      targets.push({ cartLine: { id: line.id } });
    }
    let tier = null;
    for (const candidate of context.settings.tiers) {
      if (candidate.minimumKinds <= kinds.size) tier = candidate;
    }
    const applied = Boolean(tier && tier.percentage > 0 && targets.length);
    console.error(
      JSON.stringify({
        event: "kit-deal-tier",
        kinds: kinds.size,
        minimumKinds: tier?.minimumKinds ?? null,
        percentage: tier?.percentage ?? null,
        targetCount: targets.length,
        applied,
      }),
    );
    if (!applied) return { operations: [] };
    return {
      operations: [
        {
          productDiscountsAdd: {
            candidates: [
              {
                message: `Kit Deal: ${tier.percentage}% off main gear (${tier.minimumKinds}+ kinds)`,
                targets,
                value: { percentage: { value: tier.percentage } },
              },
            ],
            selectionStrategy: "FIRST",
          },
        },
      ],
    };
  } catch {
    return { operations: [] };
  }
}
