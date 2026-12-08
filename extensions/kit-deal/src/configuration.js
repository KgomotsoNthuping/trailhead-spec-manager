const MAX_TYPES = 32;
const MAX_TYPE_LENGTH = 80;

function exactObject(value, keys) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  const ownKeys = Reflect.ownKeys(value);
  return (
    ownKeys.length === keys.length &&
    ownKeys.every(
      (key) =>
        keys.includes(key) &&
        Object.prototype.hasOwnProperty.call(
          Object.getOwnPropertyDescriptor(value, key),
          "value",
        ),
    )
  );
}

function finiteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

export function parseConfiguration(value) {
  try {
    if (!exactObject(value, ["version", "mainGearTypes", "tiers", "shipping"]))
      return null;
    if (value.version !== 1) return null;
    if (
      !Array.isArray(value.mainGearTypes) ||
      value.mainGearTypes.length === 0 ||
      value.mainGearTypes.length > MAX_TYPES
    )
      return null;
    const mainGearTypes = [];
    const seen = new Set();
    for (const raw of value.mainGearTypes) {
      if (typeof raw !== "string") return null;
      const type = raw.trim();
      if (type.length > MAX_TYPE_LENGTH * 2) return null;
      const characters = Array.from(type);
      if (
        !type ||
        characters.length > MAX_TYPE_LENGTH ||
        characters.some(
          (character) =>
            character.codePointAt(0) < 32 || character.codePointAt(0) === 127,
        ) ||
        seen.has(type.toLowerCase())
      )
        return null;
      seen.add(type.toLowerCase());
      mainGearTypes.push(type);
    }
    if (
      !Array.isArray(value.tiers) ||
      value.tiers.length === 0 ||
      value.tiers.length > mainGearTypes.length
    )
      return null;
    const tiers = [];
    let previousKinds = 0;
    let previousPercentage = 0;
    for (const tier of value.tiers) {
      if (!exactObject(tier, ["minimumKinds", "percentage"])) return null;
      if (
        !Number.isSafeInteger(tier.minimumKinds) ||
        tier.minimumKinds <= previousKinds ||
        tier.minimumKinds > mainGearTypes.length ||
        !finiteNumber(tier.percentage) ||
        tier.percentage < previousPercentage ||
        tier.percentage > 100
      )
        return null;
      tiers.push({
        minimumKinds: tier.minimumKinds,
        percentage: tier.percentage,
      });
      previousKinds = tier.minimumKinds;
      previousPercentage = tier.percentage;
    }
    const shipping = value.shipping;
    if (
      !exactObject(shipping, [
        "minimumSubtotal",
        "maximumWeightKg",
        "currencyCode",
      ])
    )
      return null;
    if (!finiteNumber(shipping.minimumSubtotal)) return null;
    const subtotalCents = Math.round(shipping.minimumSubtotal * 100);
    if (
      shipping.minimumSubtotal <= 0 ||
      !Number.isSafeInteger(subtotalCents) ||
      subtotalCents <= 0 ||
      subtotalCents / 100 !== shipping.minimumSubtotal ||
      !finiteNumber(shipping.maximumWeightKg) ||
      shipping.maximumWeightKg <= 0 ||
      !Number.isFinite(shipping.maximumWeightKg * 1000) ||
      typeof shipping.currencyCode !== "string" ||
      !/^[A-Z]{3}$/.test(shipping.currencyCode)
    )
      return null;
    return {
      version: value.version,
      mainGearTypes,
      tiers,
      shipping: {
        minimumSubtotal: shipping.minimumSubtotal,
        maximumWeightKg: shipping.maximumWeightKg,
        currencyCode: shipping.currencyCode,
      },
    };
  } catch {
    return null;
  }
}

export function parseConfigurationText(text) {
  if (typeof text !== "string") return null;
  try {
    return parseConfiguration(JSON.parse(text));
  } catch {
    return null;
  }
}
