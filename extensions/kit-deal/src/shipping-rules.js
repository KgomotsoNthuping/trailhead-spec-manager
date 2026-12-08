const GRAMS_PER_UNIT = Object.freeze({
  GRAMS: 1,
  KILOGRAMS: 1000,
  OUNCES: 28.349523125,
  POUNDS: 453.59237,
});

export function subtotalInCents(amount) {
  if (typeof amount !== "string" || !/^\d+(?:\.\d+)?$/.test(amount))
    return null;
  const [whole, fraction = ""] = amount.split(".");
  const cents = Number(whole) * 100 + Number((fraction + "00").slice(0, 2));
  return Number.isSafeInteger(cents) && cents >= 0 ? cents : null;
}

export function cartWeightInGrams(lines) {
  if (!Array.isArray(lines) || lines.length === 0) return null;
  let grams = 0;
  let compensation = 0;
  let physicalLines = 0;
  for (const line of lines) {
    if (!line || !Number.isSafeInteger(line.quantity) || line.quantity <= 0)
      return null;
    const variant = line.merchandise;
    if (
      !variant ||
      variant.__typename !== "ProductVariant" ||
      typeof variant.requiresShipping !== "boolean"
    )
      return null;
    if (!variant.requiresShipping) continue;
    if (
      typeof variant.weight !== "number" ||
      !Number.isFinite(variant.weight) ||
      variant.weight <= 0 ||
      typeof variant.weightUnit !== "string" ||
      !Object.prototype.hasOwnProperty.call(GRAMS_PER_UNIT, variant.weightUnit)
    )
      return null;
    const lineGrams =
      variant.weight * GRAMS_PER_UNIT[variant.weightUnit] * line.quantity;
    if (!Number.isFinite(lineGrams) || lineGrams <= 0) return null;
    const adjusted = lineGrams - compensation;
    const next = grams + adjusted;
    if (!Number.isFinite(next) || next <= 0) return null;
    compensation = next - grams - adjusted;
    grams = next;
    physicalLines += 1;
  }
  return { grams, physicalLines };
}

export function withinWeightLimit(grams, maximumGrams, physicalLines) {
  if (
    !Number.isFinite(grams) ||
    !Number.isFinite(maximumGrams) ||
    grams <= 0 ||
    maximumGrams <= 0
  )
    return false;
  if (grams <= maximumGrams) return true;
  const roundoff =
    Number.EPSILON * Math.max(grams, maximumGrams) * (physicalLines * 2 + 4);
  return grams - maximumGrams <= roundoff;
}

export function shippingTargets(groups) {
  if (!Array.isArray(groups)) return null;
  const methods = new Map();
  const handles = new Set();
  for (const group of groups) {
    if (!group || !Array.isArray(group.deliveryOptions)) return null;
    for (const option of group.deliveryOptions) {
      if (
        !option ||
        typeof option.handle !== "string" ||
        !option.handle ||
        /\s/.test(option.handle) ||
        typeof option.deliveryMethodType !== "string" ||
        !option.deliveryMethodType
      )
        return null;
      if (
        methods.has(option.handle) &&
        methods.get(option.handle) !== option.deliveryMethodType
      )
        return null;
      methods.set(option.handle, option.deliveryMethodType);
      if (option.deliveryMethodType === "SHIPPING") handles.add(option.handle);
    }
  }
  return [...handles].map((handle) => ({ deliveryOption: { handle } }));
}
