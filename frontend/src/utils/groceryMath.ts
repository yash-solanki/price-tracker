export type BaseUnit = "g" | "ml" | "pcs";

export interface ParsedQuantity {
  rawLabel: string;
  baseValue: number;
  baseUnit: BaseUnit;
  rateLabelUnit: "100g" | "100ml" | "1pc";
}

export interface StoreFeePolicy {
  id: "dmart" | "spencers" | "jiomart" | "amazon_in";
  name: string;
  freeDeliveryAbovePaise: number | null;
  deliveryFeePaise: number;
  pickupAvailable: boolean;
  pickupFeePaise: number;
  handlingFeePaise: number;
}

export const STORE_FEE_POLICIES: Record<StoreFeePolicy["id"], StoreFeePolicy> = {
  dmart: {
    id: "dmart",
    name: "DMart Ready",
    freeDeliveryAbovePaise: null,
    deliveryFeePaise: 4900,
    pickupAvailable: true,
    pickupFeePaise: 0,
    handlingFeePaise: 0,
  },
  jiomart: {
    id: "jiomart",
    name: "JioMart",
    freeDeliveryAbovePaise: 25000,
    deliveryFeePaise: 3000,
    pickupAvailable: false,
    pickupFeePaise: 0,
    handlingFeePaise: 0,
  },
  spencers: {
    id: "spencers",
    name: "Spencer's",
    freeDeliveryAbovePaise: 49900,
    deliveryFeePaise: 4000,
    pickupAvailable: false,
    pickupFeePaise: 0,
    handlingFeePaise: 0,
  },
  amazon_in: {
    id: "amazon_in",
    name: "Amazon.in Grocery",
    freeDeliveryAbovePaise: 49900,
    deliveryFeePaise: 4000,
    pickupAvailable: false,
    pickupFeePaise: 0,
    handlingFeePaise: 0,
  },
};

function normalizeUnitToken(
  value: number,
  rawUnit: string,
  rawLabel: string
): ParsedQuantity | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  const u = rawUnit.toLowerCase();
  if (u === "kg" || u === "kgs" || u === "kilogram" || u === "kilograms") {
    return {
      rawLabel,
      baseValue: Math.round(value * 1000),
      baseUnit: "g",
      rateLabelUnit: "100g",
    };
  }
  if (u === "g" || u === "gm" || u === "gms" || u === "gram" || u === "grams") {
    return {
      rawLabel,
      baseValue: Math.round(value),
      baseUnit: "g",
      rateLabelUnit: "100g",
    };
  }
  if (u === "lb" || u === "lbs" || u === "pound" || u === "pounds") {
    return {
      rawLabel,
      baseValue: Math.round(value * 453.6),
      baseUnit: "g",
      rateLabelUnit: "100g",
    };
  }
  if (u === "l" || u === "ltr" || u === "ltrs" || u === "liter" || u === "litre" || u === "litres") {
    return {
      rawLabel,
      baseValue: Math.round(value * 1000),
      baseUnit: "ml",
      rateLabelUnit: "100ml",
    };
  }
  if (u === "ml") {
    return {
      rawLabel,
      baseValue: Math.round(value),
      baseUnit: "ml",
      rateLabelUnit: "100ml",
    };
  }
  if (u === "dozen" || u === "doz") {
    return {
      rawLabel,
      baseValue: Math.round(value * 12),
      baseUnit: "pcs",
      rateLabelUnit: "1pc",
    };
  }
  if (
    u === "pc" ||
    u === "pcs" ||
    u === "piece" ||
    u === "pieces" ||
    u === "pack" ||
    u === "packs" ||
    u === "unit" ||
    u === "units"
  ) {
    return {
      rawLabel,
      baseValue: Math.round(value),
      baseUnit: "pcs",
      rateLabelUnit: "1pc",
    };
  }
  return null;
}

/** Extract pack weight/volume/count including dotless slugs like Nutrabay "227kg" -> 2.27 kg. */
export function parseQuantityFromText(text: string): ParsedQuantity | null {
  const clean = text.trim().replace(/[-_]/g, " ");
  if (!clean) return null;

  const multi = clean.match(
    /(\d+)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(kgs?|gms?|grams?|g|lbs?|pounds?|ltrs?|litres?|liters?|l|ml|pcs?|pieces?)\b/i
  );
  if (multi) {
    const count = Number(multi[1]);
    const each = Number(multi[2]);
    return normalizeUnitToken(count * each, multi[3], multi[0].trim());
  }

  const single = clean.match(
    /(\d+(?:\.\d+)?)\s*(kgs?|kilograms?|gms?|grams?|g|lbs?|pounds?|ltrs?|litres?|liters?|l|ml|dozens?|doz|pcs?|pieces?|packs?|units?)\b/i
  );
  if (single) {
    const rawNumStr = single[1];
    const unitRaw = single[2].toLowerCase();
    let val = Number(rawNumStr);
    // Normalize dotless slug weights ("09 kg" -> 0.9, "17kg" -> 1.7, "227kg" -> 2.27).
    if ((unitRaw === "kg" || unitRaw === "kgs") && !rawNumStr.includes(".")) {
      if (rawNumStr.startsWith("0") && val > 0 && val < 10) {
        val = val / 10;
      } else if (val >= 100 && val <= 999) {
        val = val / 100;
      } else if (val >= 11 && val <= 49 && ![15, 20, 25, 30, 40].includes(val)) {
        val = val / 10;
      }
    }
    return normalizeUnitToken(val, unitRaw, single[0].trim());
  }

  return null;
}

export interface PerKgRateInfo {
  quantityLabel: string;
  unitValue: number;
  unitKind: "g" | "ml";
  ratePerUnitPaise: number;
  rateUnitLabel: "kg" | "L";
}

/** Format user-facing pack size ("907 g", "2.27 kg", "1 L") and compute ₹/kg or ₹/L rate. */
export function computePerKgOrLiterRate(
  pricePaise: number,
  qty: ParsedQuantity | null
): PerKgRateInfo | null {
  if (!qty || qty.baseValue <= 0 || pricePaise <= 0 || qty.baseUnit === "pcs") {
    return null;
  }
  const v = qty.baseValue;
  if (qty.baseUnit === "g") {
    const lbl =
      v >= 1000 && v % 1000 === 0
        ? `${v / 1000} kg`
        : v >= 1000
          ? `${(v / 1000).toFixed(2).replace(/\.?0+$/, "")} kg`
          : `${v} g`;
    return {
      quantityLabel: lbl,
      unitValue: v,
      unitKind: "g",
      ratePerUnitPaise: Math.round((pricePaise * 1000) / v),
      rateUnitLabel: "kg",
    };
  }
  const lbl =
    v >= 1000 && v % 1000 === 0
      ? `${v / 1000} L`
      : v >= 1000
        ? `${(v / 1000).toFixed(2).replace(/\.?0+$/, "")} L`
        : `${v} ml`;
  return {
    quantityLabel: lbl,
    unitValue: v,
    unitKind: "ml",
    ratePerUnitPaise: Math.round((pricePaise * 1000) / v),
    rateUnitLabel: "L",
  };
}

/** Compute normalized unit rate: per 100g, per 100ml, or per 1pc in paise. */
export function computeUnitPricePaise(
  pricePaise: number,
  qty: ParsedQuantity | null
): { unitPricePaise: number; rateUnit: "100g" | "100ml" | "1pc" } | null {
  if (!qty || qty.baseValue <= 0 || pricePaise <= 0) return null;
  if (qty.baseUnit === "pcs") {
    return {
      unitPricePaise: Math.round(pricePaise / qty.baseValue),
      rateUnit: "1pc",
    };
  }
  return {
    unitPricePaise: Math.round((pricePaise * 100) / qty.baseValue),
    rateUnit: qty.rateLabelUnit,
  };
}

/** Compute delivery fee, handling fee, and gap to unlock free delivery for a store subtotal. */
export function calculateStoreFees(
  storeId: StoreFeePolicy["id"],
  subtotalPaise: number,
  matchedCount: number,
  dmartMode: "delivery" | "pickup"
): {
  deliveryFeePaise: number;
  handlingFeePaise: number;
  freeDeliveryAbovePaise: number | null;
  freeDeliveryGapPaise: number | null;
  totalPaise: number;
} {
  const policy = STORE_FEE_POLICIES[storeId];
  if (matchedCount === 0 || subtotalPaise <= 0) {
    return {
      deliveryFeePaise: 0,
      handlingFeePaise: 0,
      freeDeliveryAbovePaise: policy.freeDeliveryAbovePaise,
      freeDeliveryGapPaise: null,
      totalPaise: 0,
    };
  }

  if (storeId === "dmart" && dmartMode === "pickup") {
    return {
      deliveryFeePaise: policy.pickupFeePaise,
      handlingFeePaise: policy.handlingFeePaise,
      freeDeliveryAbovePaise: 0,
      freeDeliveryGapPaise: 0,
      totalPaise: subtotalPaise + policy.pickupFeePaise + policy.handlingFeePaise,
    };
  }

  const threshold = policy.freeDeliveryAbovePaise;
  const freeUnlocked = threshold !== null && subtotalPaise >= threshold;
  const deliveryFeePaise = freeUnlocked ? 0 : policy.deliveryFeePaise;
  const freeDeliveryGapPaise =
    threshold !== null && !freeUnlocked ? threshold - subtotalPaise : 0;

  return {
    deliveryFeePaise,
    handlingFeePaise: policy.handlingFeePaise,
    freeDeliveryAbovePaise: threshold,
    freeDeliveryGapPaise,
    totalPaise: subtotalPaise + deliveryFeePaise + policy.handlingFeePaise,
  };
}

const ACCESSORY_TRAP_WORDS = [
  "chocolate",
  "biscuit",
  "cookie",
  "cake",
  "soap",
  "shampoo",
  "lotion",
  "face wash",
  "body wash",
  "sheet mask",
  "mask",
  "masala",
  "chips",
  "noodle",
  "powder",
  "seeds",
  "seed",
  "gardening",
  "plant",
  "sapling",
  "skin",
  "facial",
  "dehydrated",
  "chowmein",
  "fried",
  "bowl",
  "set",
  "almond",
  "peanut",
  "cashew",
  "cookware",
];

const KNOWN_GROCERY_BRANDS = new Set([
  "amul",
  "tata",
  "aashirvaad",
  "fortune",
  "maggi",
  "nestle",
  "britannia",
  "saffola",
  "kissan",
  "mother",
  "surf",
  "tide",
  "dettol",
  "colgate",
]);

/** Score candidate title + quantity relevance against user's grocery line item. */
export function scoreGroceryCandidate(
  query: string,
  candidateTitle: string,
  candidateQty: ParsedQuantity | null,
  targetQty: ParsedQuantity | null
): number {
  const qTokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
  const cLower = candidateTitle.toLowerCase();
  const cTokens = cLower.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);

  if (qTokens.length === 0 || cTokens.length === 0) return -1;

  // Reject mismatch traps such as "Milk Chocolate" when searching "Milk".
  for (const trap of ACCESSORY_TRAP_WORDS) {
    if (cLower.includes(trap) && !query.toLowerCase().includes(trap)) {
      return -1;
    }
  }

  // Enforce requested brand match (prevents "Amul Butter" matching "Almond Butter").
  if (qTokens.length >= 2 && KNOWN_GROCERY_BRANDS.has(qTokens[0])) {
    if (!cTokens.some((ct) => ct === qTokens[0])) {
      return -1;
    }
  }

  let matched = 0;
  for (const qt of qTokens) {
    if (cTokens.some((ct) => ct === qt || ct.startsWith(qt))) {
      matched += 1;
    }
  }
  const recall = matched / qTokens.length;
  if (recall < 0.5) return -1;

  let score = recall * 100;
  if (targetQty && candidateQty) {
    if (targetQty.baseUnit === candidateQty.baseUnit) {
      score += 25;
      const ratio =
        Math.min(targetQty.baseValue, candidateQty.baseValue) /
        Math.max(targetQty.baseValue, candidateQty.baseValue);
      score += ratio * 30;
    } else {
      score -= 10;
    }
  }

  // Slight preference for concise, core grocery SKUs over combo hampers.
  score -= Math.max(0, cTokens.length - qTokens.length) * 1.5;
  return score;
}
