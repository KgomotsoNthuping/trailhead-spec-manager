import { parseConfiguration } from "./configuration.js";

export function readRunContext(input, requiredClass) {
  const inactive = { enabled: false, settings: null };
  try {
    if (!input || typeof input !== "object" || Array.isArray(input))
      return inactive;
    const discount = input.discount;
    if (
      !discount ||
      !Array.isArray(discount.discountClasses) ||
      !discount.discountClasses.includes(requiredClass)
    )
      return inactive;
    return {
      enabled: true,
      settings: parseConfiguration(discount.configuration?.jsonValue),
    };
  } catch {
    return inactive;
  }
}

export function configurationSummary(settings) {
  if (!settings)
    return JSON.stringify({ event: "kit-deal-config", valid: false });
  return JSON.stringify({
    event: "kit-deal-config",
    valid: true,
    version: settings.version,
    mainGearTypeCount: settings.mainGearTypes.length,
    tiers: settings.tiers.slice(0, 4),
    omittedTierCount: Math.max(0, settings.tiers.length - 4),
    shipping: settings.shipping,
  });
}
