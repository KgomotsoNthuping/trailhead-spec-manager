import { configurationSummary, readRunContext } from "./run-context.js";

export function cartDeliveryOptionsDiscountsGenerateRun(input) {
  const context = readRunContext(input, "SHIPPING");
  if (context.enabled) console.error(configurationSummary(context.settings));
  return { operations: [] };
}
