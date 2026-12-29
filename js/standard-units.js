// js/standard-units.js — StoreWise Smart Unit Rules
// Defines realistic, usable units for each common grocery/kirana item.
// The first unit in `units` is the default/standard unit; all listed units
// are allowed (e.g., Milk -> litre, ml, packet, bottle; Rice -> kg, g, packet).
// Nonsensical units (e.g., Rice in litre, Oil in piece) remain blocked.
(function (global) {
  "use strict";

  // Ordered from most specific to most general.
  const UNIT_RULES = [
    // Specific multi-word overrides first
    { units: ["packet", "box", "piece"], patterns: [/\bmilk\s+powder\b/i, /\brice\s+(?:crisps?|wafers?|cakes?|noodles?|puffs?|crackers?|biscuits?)\b/i] },
    { units: ["bottle", "litre", "ml", "packet"], patterns: [/\bhair\s+oil\b/i, /\btoilet\s+cleaner\b/i, /\bfloor\s+cleaner\b/i, /\bdishwash\s+liquid\b/i, /\bhand\s*wash\b/i, /\bshampoo\b/i, /\bharpic\b/i, /\blizol\b/i, /\bphenyl\b/i] },
    { units: ["bottle", "litre", "ml", "box"], patterns: [/\bwater\s+bottle\b/i, /\bcold\s+drink\b/i, /\bsoft\s+drink\b/i, /\bsyrup\b/i, /\bketchup\b/i, /\bsauce\b/i, /\bjuice\b/i] },

    // Oils & Liquids
    { units: ["litre", "ml", "packet", "bottle"], patterns: [/\bcooking\s+oil\b/i, /\bsunflower\s+oil\b/i, /\bgroundnut\s+oil\b/i, /\bmustard\s+oil\b/i, /\bcoconut\s+oil\b/i, /\bolive\s+oil\b/i, /\bsesame\s+oil\b/i, /\bgingelly\s+oil\b/i, /\brice\s+bran\s+oil\b/i, /\brefined\s+oil\b/i, /\bpalm\s+oil\b/i, /\bsoyabean\s+oil\b/i, /\bedible\s+oil\b/i, /\boil\b/i, /\bvinegar\b/i] },
    { units: ["litre", "ml", "packet", "bottle"], patterns: [/\bmilk\b/i, /ಹಾಲು/, /\bhaalu\b/i, /\bbuttermilk\b/i] },
    { units: ["kg", "g", "litre", "ml", "packet", "bottle"], patterns: [/\bghee\b/i, /\bhoney\b/i, /\bcurd\b/i, /\byogurt\b/i] },
    { units: ["litre", "ml", "bottle"], patterns: [/\bpetrol\b/i, /\bdiesel\b/i, /\bkerosene\b/i] },

    // Grains, Flours, Pulses & Dry Groceries
    { units: ["kg", "g", "packet"], patterns: [/\bbasmati\s+rice\b/i, /\bsona\s+masoori\b/i, /\bbrown\s+rice\b/i, /\bboiled\s+rice\b/i, /\bidli\s+rice\b/i, /\braw\s+rice\b/i, /\brice\s+flour\b/i, /\brice\b/i, /\bakki\b/i, /ಅಕ್ಕಿ/] },
    { units: ["kg", "g", "packet"], patterns: [/\bwheat\b/i, /\batta\b/i, /\bmaida\b/i, /\brava\b/i, /\bsooji\b/i, /\bsuji\b/i, /\bbesan\b/i, /\bflour\b/i, /\bdal\b/i, /\bdhal\b/i, /\btoor\b/i, /\bmoong\b/i, /\burad\b/i, /\bchana\b/i, /\bmasoor\b/i, /\brajma\b/i, /\bsugar\b/i, /\bsakkare\b/i, /ಸಕ್ಕರೆ/, /\bjaggery\b/i, /\bbella\b/i, /ಬೆಲ್ಲ/, /\bsalt\b/i, /\buppu\b/i, /ಉಪ್ಪು/, /\bpoha\b/i, /\bavalakki\b/i, /\bragi\b/i, /\bjowar\b/i, /\bbajra\b/i, /\bsabudana\b/i, /\bsago\b/i, /\bgroundnut\b/i, /\bpeanut\b/i] },

    // Tea, Coffee & Spices
    { units: ["packet", "kg", "g", "box", "bottle"], patterns: [/\btea\s+powder\b/i, /\btea\b/i, /\bcoffee\s+powder\b/i, /\bcoffee\b/i] },
    { units: ["packet", "g", "kg", "box"], patterns: [/\bturmeric\b/i, /\bchilli\s+powder\b/i, /\bcoriander\b/i, /\bcumin\b/i, /\bjeera\b/i, /\bpepper\b/i, /\bmasala\b/i, /\bspice\b/i] },

    // Fresh Produce
    { units: ["kg", "g", "piece"], patterns: [/\bpotato\b/i, /\bonion\b/i, /\btomato\b/i, /\bgarlic\b/i, /\bginger\b/i] },
    { units: ["piece", "kg", "box"], patterns: [/\bcoconut\b/i] },

    // Dairy Solids
    { units: ["packet", "g", "kg", "box", "piece"], patterns: [/\bbutter\b/i, /\bcheese\b/i, /\bpaneer\b/i] },

    // Snacks & Packaged Foods
    { units: ["packet", "box", "piece"], patterns: [/\bbiscuits?\b/i, /\bchips\b/i, /\bkurkure\b/i, /\blays\b/i, /\bmaggi\b/i, /\bnoodles?\b/i, /\bpasta\b/i, /\bbread\b/i, /\brusk\b/i, /\bnamkeen\b/i, /\bmixture\b/i, /\bwafers?\b/i, /\bchocolate\b/i] },

    // Household & Personal Care
    { units: ["packet", "kg", "g", "box"], patterns: [/\bwashing\s+powder\b/i, /\bdetergent\s+powder\b/i, /\bdetergent\b/i, /\bsurf\b/i] },
    { units: ["piece", "packet", "box"], patterns: [/\bbath\s+soap\b/i, /\bsoap\b/i, /\btoothbrush\b/i, /\btoothpaste\b/i, /\bcomb\b/i, /\brazor\b/i, /\bbattery\b/i, /\bbulb\b/i, /\bcandle\b/i, /\bagarbatti\b/i, /\bincense\b/i, /\bmatch\s*box\b/i] },
    { units: ["piece", "box", "packet"], patterns: [/\beggs?\b/i] }
  ];

  function getAllowedUnits(productName) {
    const clean = String(productName || "").trim();
    if (!clean) return null;

    for (const rule of UNIT_RULES) {
      if (rule.patterns.some((rx) => rx.test(clean))) {
        return rule.units.slice();
      }
    }
    return null;
  }

  function getStandardUnit(productName) {
    const allowed = getAllowedUnits(productName);
    return allowed && allowed.length ? allowed[0] : null;
  }

  function validateProductUnit(productName, selectedUnit) {
    const allowedUnits = getAllowedUnits(productName);
    if (!allowedUnits || !allowedUnits.length) {
      return { valid: true, standardUnit: null, allowedUnits: null, message: "" };
    }

    const actual = String(selectedUnit || "").trim().toLowerCase();
    const isAllowed = allowedUnits.some((u) => u.toLowerCase() === actual);
    if (isAllowed) {
      return { valid: true, standardUnit: allowedUnits[0], allowedUnits, message: "" };
    }

    return {
      valid: false,
      standardUnit: allowedUnits[0],
      allowedUnits,
      message: `"${String(productName).trim()}" can only use: ${allowedUnits.join(", ")} (not "${selectedUnit || "empty"}").`
    };
  }

  global.getAllowedUnits = getAllowedUnits;
  global.getStandardUnit = getStandardUnit;
  global.validateProductUnit = validateProductUnit;
})(window);
