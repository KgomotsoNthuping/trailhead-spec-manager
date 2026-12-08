import { configurationSummary, readRunContext } from "./run-context.js";

export function cartLinesDiscountsGenerateRun(input) {
  const context = readRunContext(input, "PRODUCT");
  if (context.enabled) console.error(configurationSummary(context.settings));
  return { operations: [] };
}
