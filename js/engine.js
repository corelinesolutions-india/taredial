/* Taredial conversion & recipe-scaler engine (zero dependencies, browser + Node compatible) */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.TaredialEngine = factory();
  }
})(typeof self !== "undefined" ? self : globalThis, function () {
  "use strict";

  const US_CUP_ML = 236.5882365;
  const LEGAL_CUP_ML = 240;
  const METRIC_CUP_ML = 250;
  const RATIO_LEGAL = LEGAL_CUP_ML / US_CUP_ML; // 1.01442068...
  const RATIO_METRIC = METRIC_CUP_ML / US_CUP_ML; // 1.05668821...
  const GRAMS_PER_OZ = 28.349523125;

  const SYSTEMS = {
    us: {
      id: "us",
      shortLabel: "US 236.6\u00a0ml",
      name: "US customary (236.6\u00a0ml)",
      cupMl: 236.6,
      tbspPerCup: 16,
      tspPerCup: 48,
      tbspMl: 14.79
    },
    legal: {
      id: "legal",
      shortLabel: "US legal 240\u00a0ml",
      name: "US legal (240\u00a0ml)",
      cupMl: 240,
      tbspPerCup: 16, // 15/240
      tspPerCup: 48, // 5/240
      tbspMl: 15
    },
    uk: {
      id: "uk",
      shortLabel: "UK 250\u00a0ml",
      name: "UK metric (250\u00a0ml)",
      cupMl: 250,
      tbspPerCup: 250 / 15, // 15/250 cup per tbsp
      tspPerCup: 250 / 5, // 5/250 cup per tsp
      tbspMl: 15
    },
    au: {
      id: "au",
      shortLabel: "AU 250\u00a0ml",
      name: "Australian (250\u00a0ml)",
      cupMl: 250,
      tbspPerCup: 250 / 20, // 20/250 = 0.08 cup per tbsp
      tspPerCup: 250 / 5, // 5/250 = 0.02 cup per tsp
      tbspMl: 20
    }
  };

  const INGREDIENTS = [
    {
      id: "ap-flour",
      name: "All-purpose / plain flour",
      shortName: "All-purpose flour",
      aliases: ["all-purpose flour", "all purpose flour", "ap flour", "plain flour", "flour", "self-raising flour", "self raising flour", "white flour"],
      ka: 120,
      usda: 125,
      aww: 150,
      fillColor: "#F5EFE4",
      page: "/flour-cups-to-grams",
      methods: [
        { id: "default", label: "Fluffed & levelled", usOnly: false },
        { id: "packed", label: "Packed (up to 160\u00a0g)", usOnly: true, usGrams: 160, sourceNote: "Packed cup, up to 160\u00a0g (King Arthur)" }
      ],
      defaultMethod: "default",
      sourceUs: "King Arthur Baking (120\u00a0g, fluffed, scooped and levelled)",
      sourceAu: "Australian Women\u2019s Weekly (150\u00a0g plain flour)"
    },
    {
      id: "bread-flour",
      name: "Bread flour",
      shortName: "Bread flour",
      aliases: ["bread flour", "strong flour", "strong white flour", "high-protein flour"],
      ka: 120,
      usda: null,
      aww: 160,
      fillColor: "#EFE6D5",
      page: "/flour-cups-to-grams",
      methods: [
        { id: "default", label: "Fluffed & levelled", usOnly: false },
        { id: "packed", label: "Packed (up to 160\u00a0g)", usOnly: true, usGrams: 160, sourceNote: "Packed cup, up to 160\u00a0g (King Arthur)" }
      ],
      defaultMethod: "default",
      sourceUs: "King Arthur Baking (120\u00a0g)",
      sourceAu: "Australian Women\u2019s Weekly (160\u00a0g)"
    },
    {
      id: "whole-wheat-flour",
      name: "Whole wheat / wholemeal flour",
      shortName: "Whole wheat flour",
      aliases: ["whole wheat flour", "wholewheat flour", "wholemeal flour", "wholemeal", "whole-wheat flour"],
      ka: 113,
      usda: null,
      aww: 160,
      fillColor: "#D8C2A2",
      page: "/flour-cups-to-grams",
      methods: [],
      defaultMethod: "default",
      sourceUs: "King Arthur Baking (113\u00a0g)",
      sourceAu: "Australian Women\u2019s Weekly (160\u00a0g wholemeal self-raising)"
    },
    {
      id: "granulated-sugar",
      name: "Granulated white sugar",
      shortName: "Granulated sugar",
      aliases: ["granulated sugar", "white sugar", "sugar", "granulated white sugar", "table sugar"],
      ka: 198,
      usda: 200,
      aww: 220,
      fillColor: "#FAF7F2",
      page: "/sugar-cups-to-grams",
      methods: [],
      defaultMethod: "default",
      sourceUs: "King Arthur Baking (198\u00a0g)",
      sourceAu: "Australian Women\u2019s Weekly (220\u00a0g)"
    },
    {
      id: "caster-sugar",
      name: "Caster / superfine sugar",
      shortName: "Caster sugar",
      aliases: ["caster sugar", "castor sugar", "superfine sugar", "bakers sugar", "baker's sugar"],
      ka: 190,
      usda: null,
      aww: null,
      fillColor: "#FBF9F5",
      page: "/sugar-cups-to-grams",
      methods: [],
      defaultMethod: "default",
      sourceUs: "King Arthur Baking (190\u00a0g, Baker\u2019s Special Sugar)",
      sourceAu: null
    },
    {
      id: "brown-sugar",
      name: "Brown sugar",
      shortName: "Brown sugar",
      aliases: ["brown sugar", "light brown sugar", "dark brown sugar", "packed brown sugar", "soft brown sugar"],
      ka: 213,
      usda: 220,
      aww: 220,
      fillColor: "#B37A48",
      page: "/brown-sugar-cups-to-grams",
      methods: [
        { id: "packed", label: "Packed", usOnly: false },
        { id: "unpacked", label: "Unpacked (USDA)", usOnly: false, usGrams: 145, overrideAu: false, sourceNote: "USDA FoodData Central (145\u00a0g unpacked)" }
      ],
      defaultMethod: "packed",
      sourceUs: "King Arthur Baking (213\u00a0g, packed)",
      sourceAu: "Australian Women\u2019s Weekly (220\u00a0g firmly packed)"
    },
    {
      id: "butter",
      name: "Butter",
      shortName: "Butter",
      aliases: ["butter", "unsalted butter", "salted butter", "melted butter", "softened butter"],
      ka: 226,
      usda: 227,
      aww: null,
      fillColor: "#F2DA7A",
      page: "/butter-cups-to-grams",
      methods: [],
      defaultMethod: "default",
      sourceUs: "King Arthur Baking (226\u00a0g; 1/2 cup = 113\u00a0g, 1 US stick = 113\u00a0g)",
      sourceAu: null
    },
    {
      id: "rolled-oats",
      name: "Rolled oats (old-fashioned / quick)",
      shortName: "Rolled oats",
      aliases: ["rolled oats", "oats", "old-fashioned oats", "old fashioned oats", "quick oats", "porridge oats", "oatmeal"],
      ka: 89,
      usda: 81,
      aww: 90,
      fillColor: "#DFCBA9",
      page: "/oats-cups-to-grams",
      methods: [],
      defaultMethod: "default",
      sourceUs: "King Arthur Baking (89\u00a0g old-fashioned/quick; brands vary up to 113\u00a0g)",
      sourceAu: "Australian Women\u2019s Weekly (90\u00a0g)"
    },
    {
      id: "rice-dry",
      name: "Long-grain rice (uncooked)",
      shortName: "Uncooked rice",
      aliases: ["uncooked rice", "dry rice", "long-grain rice", "long grain rice", "white rice", "basmati rice", "jasmine rice", "rice"],
      ka: 198,
      usda: 185,
      aww: 200,
      fillColor: "#F2EEE5",
      page: "/rice-cups-to-grams",
      methods: [],
      defaultMethod: "default",
      sourceUs: "King Arthur Baking (198\u00a0g; 1/2 cup = 99\u00a0g, dry/uncooked)",
      sourceAu: "Australian Women\u2019s Weekly (200\u00a0g, dry/uncooked)"
    },
    {
      id: "honey",
      name: "Honey",
      shortName: "Honey",
      aliases: ["honey", "liquid honey", "runny honey"],
      ka: 336,
      usda: 339,
      aww: 360,
      fillColor: "#D89328",
      page: "/honey-cups-to-grams",
      methods: [],
      defaultMethod: "default",
      sourceUs: "King Arthur Baking (336\u00a0g; 21\u00a0g per tbsp \u00d7 16)",
      sourceAu: "Australian Women\u2019s Weekly (360\u00a0g)"
    },
    {
      id: "maple-syrup",
      name: "Maple syrup",
      shortName: "Maple syrup",
      aliases: ["maple syrup", "pure maple syrup"],
      ka: 312,
      usda: null,
      aww: null,
      fillColor: "#A6571B",
      page: "/honey-cups-to-grams",
      methods: [],
      defaultMethod: "default",
      sourceUs: "King Arthur Baking (312\u00a0g; 1/2 cup = 156\u00a0g)",
      sourceAu: null
    },
    {
      id: "cocoa-powder",
      name: "Cocoa powder, unsweetened",
      shortName: "Cocoa powder",
      aliases: ["cocoa powder", "unsweetened cocoa", "cocoa", "dutch cocoa", "dutch-process cocoa"],
      ka: 84,
      usda: 86,
      aww: 100,
      fillColor: "#633D2B",
      page: "/cocoa-powder-cups-to-grams",
      methods: [],
      defaultMethod: "default",
      sourceUs: "King Arthur Baking (84\u00a0g; 1/2 cup = 42\u00a0g)",
      sourceAu: "Australian Women\u2019s Weekly (100\u00a0g)"
    },
    {
      id: "powdered-sugar",
      name: "Confectioners\u2019 / powdered / icing sugar",
      shortName: "Powdered sugar",
      aliases: ["powdered sugar", "confectioners sugar", "confectioners' sugar", "confectioners\u2019 sugar", "icing sugar"],
      ka: 113,
      usda: 120,
      aww: 160,
      fillColor: "#FCFBF8",
      page: "/powdered-sugar-cups-to-grams",
      methods: [
        { id: "unsifted", label: "Unsifted", usOnly: false },
        { id: "sifted", label: "Sifted (USDA)", usOnly: false, usGrams: 100, overrideAu: false, sourceNote: "USDA FoodData Central (100\u00a0g sifted)" }
      ],
      defaultMethod: "unsifted",
      sourceUs: "King Arthur Baking (113\u00a0g unsifted)",
      sourceAu: "Australian Women\u2019s Weekly (160\u00a0g icing sugar)"
    },
    {
      id: "milk",
      name: "Milk, fresh",
      shortName: "Milk",
      aliases: ["milk", "whole milk", "fresh milk", "skim milk", "semi-skimmed milk"],
      ka: 227,
      usda: null,
      aww: null,
      fillColor: "#F6F3EB",
      page: "/",
      methods: [],
      defaultMethod: "default",
      sourceUs: "King Arthur Baking (227\u00a0g)",
      sourceAu: null
    },
    {
      id: "water",
      name: "Water",
      shortName: "Water",
      aliases: ["water", "warm water", "cold water", "boiling water"],
      ka: 227,
      usda: null,
      aww: null,
      fillColor: "#CFE1E8",
      page: "/",
      methods: [],
      defaultMethod: "default",
      sourceUs: "King Arthur Baking (227\u00a0g)",
      sourceAu: null
    },
    {
      id: "vegetable-oil",
      name: "Vegetable oil",
      shortName: "Vegetable oil",
      aliases: ["vegetable oil", "oil", "canola oil", "sunflower oil", "neutral oil", "cooking oil"],
      ka: 198,
      usda: 218,
      aww: null,
      fillColor: "#E8C858",
      page: "/",
      methods: [],
      defaultMethod: "default",
      sourceUs: "King Arthur Baking (198\u00a0g; USDA soybean oil 218\u00a0g)",
      sourceAu: null
    },
    {
      id: "chocolate-chips",
      name: "Chocolate chips",
      shortName: "Chocolate chips",
      aliases: ["chocolate chips", "choc chips", "semisweet chocolate chips", "dark chocolate chips"],
      ka: 170,
      usda: null,
      aww: 190,
      fillColor: "#4A2E20",
      page: "/",
      methods: [],
      defaultMethod: "default",
      sourceUs: "King Arthur Baking (170\u00a0g)",
      sourceAu: "Australian Women\u2019s Weekly (190\u00a0g)"
    }
  ];

  const ING_MAP = Object.create(null);
  for (const ing of INGREDIENTS) ING_MAP[ing.id] = ing;

  function getIngredient(id) {
    return ING_MAP[id] || INGREDIENTS[0];
  }

  function getSystem(id) {
    return SYSTEMS[id] || SYSTEMS.us;
  }

  function getAvailableMethods(ingredientId, systemId) {
    const ing = getIngredient(ingredientId);
    if (!ing.methods || !ing.methods.length) return [];
    return ing.methods.filter((m) => !m.usOnly || systemId === "us");
  }

  function resolveMethod(ingredientId, systemId, requestedMethod) {
    const available = getAvailableMethods(ingredientId, systemId);
    if (!available.length) return "default";
    const found = available.find((m) => m.id === requestedMethod);
    return found ? found.id : available[0].id;
  }

  function gramsPerCupInfo(ingredientId, systemId, methodId) {
    const ing = getIngredient(ingredientId);
    const sys = getSystem(systemId);
    const requested = (ing.methods || []).find((m) => m.id === methodId);
    // Packed flour is a US measuring method. Carry it into the US legal cup by volume,
    // but keep Australian/UK published cups on their fluffed figure and label that method.
    const method = (requested && requested.id === "packed" && requested.usOnly && sys.id === "legal")
      ? "packed"
      : resolveMethod(ingredientId, sys.id, methodId);
    const methodObj = (ing.methods || []).find((m) => m.id === method);

    if (methodObj && typeof methodObj.usGrams === "number") {
      if (sys.id === "us") {
        return {
          gramsPerCup: methodObj.usGrams,
          estimated: false,
          derived: false,
          label: methodObj.sourceNote
        };
      }
      if (sys.id === "legal") {
        return {
          gramsPerCup: methodObj.usGrams * RATIO_LEGAL,
          estimated: false,
          derived: true,
          label: methodObj.sourceNote + "; derived from the US cup by volume"
        };
      }
      return {
        gramsPerCup: methodObj.usGrams * RATIO_METRIC,
        estimated: true,
        derived: true,
        label: sys.id === "uk"
          ? "250\u00a0ml metric cup, estimated by volume from " + methodObj.sourceNote
          : "Estimated by volume from " + methodObj.sourceNote
      };
    }

    if (sys.id === "us") {
      return {
        gramsPerCup: ing.ka,
        estimated: false,
        derived: false,
        label: ing.sourceUs
      };
    }

    if (sys.id === "legal") {
      return {
        gramsPerCup: ing.ka * RATIO_LEGAL,
        estimated: false,
        derived: true,
        label: "Derived from the US cup by volume (KA \u00d7 240/236.6)"
      };
    }

    if (sys.id === "au") {
      if (typeof ing.aww === "number") {
        return {
          gramsPerCup: ing.aww,
          estimated: false,
          derived: false,
          label: ing.sourceAu
        };
      }
      return {
        gramsPerCup: ing.ka * RATIO_METRIC,
        estimated: true,
        derived: true,
        label: "Estimated by volume from the US weight"
      };
    }

    if (typeof ing.aww === "number") {
      return {
        gramsPerCup: ing.aww,
        estimated: false,
        derived: false,
        label: "250\u00a0ml metric cup (AWW 250\u00a0ml reference)"
      };
    }
    return {
      gramsPerCup: ing.ka * RATIO_METRIC,
      estimated: true,
      derived: true,
      label: "250\u00a0ml metric cup, estimated by volume from the US weight"
    };
  }

  function convertToGrams(amount, unit, ingredientId, systemId, methodId) {
    const sys = getSystem(systemId);
    const info = gramsPerCupInfo(ingredientId, sys.id, methodId);
    let cups = 0;
    if (unit === "cup") cups = amount;
    else if (unit === "tbsp") cups = amount / sys.tbspPerCup;
    else if (unit === "tsp") cups = amount / sys.tspPerCup;
    else if (unit === "g") {
      const grams = amount;
      return {
        grams,
        ounces: grams / GRAMS_PER_OZ,
        cups: grams / info.gramsPerCup,
        gramsPerCup: info.gramsPerCup,
        estimated: info.estimated,
        derived: info.derived,
        sourceLabel: info.label
      };
    } else if (unit === "oz") {
      const grams = amount * GRAMS_PER_OZ;
      return {
        grams,
        ounces: amount,
        cups: grams / info.gramsPerCup,
        gramsPerCup: info.gramsPerCup,
        estimated: info.estimated,
        derived: info.derived,
        sourceLabel: info.label
      };
    } else if (unit === "stick") {
      const grams = amount * 113;
      return {
        grams,
        ounces: grams / GRAMS_PER_OZ,
        cups: grams / info.gramsPerCup,
        gramsPerCup: info.gramsPerCup,
        estimated: false,
        derived: false,
        sourceLabel: "1 US stick = 113\u00a0g (1/2 US cup, King Arthur & USDA)"
      };
    } else {
      cups = amount;
    }

    const grams = cups * info.gramsPerCup;
    return {
      grams,
      ounces: grams / GRAMS_PER_OZ,
      cups,
      gramsPerCup: info.gramsPerCup,
      estimated: info.estimated,
      derived: info.derived,
      sourceLabel: info.label
    };
  }

  function convertGramsToCups(grams, ingredientId, systemId, methodId) {
    const info = gramsPerCupInfo(ingredientId, systemId, methodId);
    const cups = grams / info.gramsPerCup;
    return {
      grams,
      ounces: grams / GRAMS_PER_OZ,
      cups,
      cupsDisplay: formatCupsWithFraction(cups),
      gramsPerCup: info.gramsPerCup,
      estimated: info.estimated,
      derived: info.derived,
      sourceLabel: info.label
    };
  }

  function formatGrams(g) {
    if (!Number.isFinite(g) || g < 0) return "0";
    if (g > 0 && g < 10) {
      return Number(g.toFixed(1)).toString();
    }
    return String(Math.round(g));
  }

  function formatOunces(g) {
    if (!Number.isFinite(g) || g < 0) return "0.00";
    return (g / GRAMS_PER_OZ).toFixed(2);
  }

  const COMMON_FRACTIONS = [
    { val: 0, str: "" },
    { val: 1 / 8, str: "\u215b" },
    { val: 1 / 4, str: "\u00bc" },
    { val: 1 / 3, str: "\u2153" },
    { val: 3 / 8, str: "\u215c" },
    { val: 1 / 2, str: "\u00bd" },
    { val: 2 / 3, str: "\u2154" },
    { val: 3 / 4, str: "\u00be" },
    { val: 1, str: "1" }
  ];

  function nearestFraction(val) {
    const whole = Math.floor(val);
    const frac = val - whole;
    let best = null;
    let bestDiff = Infinity;
    for (const f of COMMON_FRACTIONS) {
      const diff = Math.abs(frac - f.val);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = f;
      }
    }
    if (best && bestDiff <= 0.02) {
      if (best.val === 1) return String(whole + 1);
      if (best.val === 0) return String(whole);
      return whole > 0 ? whole + "\u202f" + best.str : best.str;
    }
    return null;
  }

  function cupWord(amount) {
    return Number.isFinite(amount) && amount > 1 ? "cups" : "cup";
  }

  function formatUnitAmount(amount, unit) {
    const n = Number(amount);
    if (unit === "cup") return cupWord(n);
    if (unit === "stick") return n > 1 ? "sticks" : "stick";
    return unit || "";
  }

  function formatCupsWithFraction(cups) {
    if (!Number.isFinite(cups) || cups <= 0) return "0 cups";
    const unitWord = cupWord(cups);
    const dec = Number(cups.toFixed(2)).toString();
    const frac = nearestFraction(cups);
    if (frac && frac !== dec) {
      return frac + "\u00a0" + unitWord + " (" + dec + ")";
    }
    return (frac || dec) + "\u00a0" + unitWord;
  }

  function formatAmountClean(val) {
    if (!Number.isFinite(val) || val <= 0) return "0";
    const frac = nearestFraction(val);
    if (frac) return frac;
    if (val >= 10) return Number(val.toFixed(1)).toString();
    return Number(val.toFixed(2)).toString();
  }

  const UNICODE_FRACS = {
    "\u00bc": 0.25,
    "\u00bd": 0.5,
    "\u00be": 0.75,
    "\u2153": 1 / 3,
    "\u2154": 2 / 3,
    "\u215b": 0.125,
    "\u215c": 0.375,
    "\u215d": 0.625,
    "\u215e": 0.875
  };

  function parseAmount(raw) {
    if (typeof raw === "number") {
      return Number.isFinite(raw) && raw > 0 ? raw : null;
    }
    if (typeof raw !== "string") return null;
    const s = raw.trim().replace(/,/g, ".");
    if (!s || s.startsWith("-")) return null;

    for (const [ch, val] of Object.entries(UNICODE_FRACS)) {
      if (s.includes(ch)) {
        const idx = s.indexOf(ch);
        const before = s.slice(0, idx).trim();
        const after = s.slice(idx + 1).trim();
        if (after) return null;
        if (!before) return val;
        if (/^\d+$/.test(before)) return Number(before) + val;
        return null;
      }
    }

    const mixed = s.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
    if (mixed) {
      const den = Number(mixed[3]);
      if (den === 0) return null;
      const out = Number(mixed[1]) + Number(mixed[2]) / den;
      return out > 0 ? out : null;
    }

    const frac = s.match(/^(\d+)\s*\/\s*(\d+)$/);
    if (frac) {
      const den = Number(frac[2]);
      if (den === 0) return null;
      const out = Number(frac[1]) / den;
      return out > 0 ? out : null;
    }

    if (/^\d*\.?\d+$/.test(s)) {
      const n = Number(s);
      return Number.isFinite(n) && n > 0 ? n : null;
    }

    return null;
  }

  function matchIngredientName(text) {
    const clean = text.toLowerCase().replace(/[^\w\s'-]/g, " ").replace(/\s+/g, " ").trim();
    if (!clean) return null;
    if (clean.includes("cooked") && clean.includes("rice")) {
      return { blocked: "Cooked rice weighs more per cup than dry rice and is not converted here." };
    }
    if (clean.includes("cooked") && clean.includes("oat")) {
      return { blocked: "Cooked oats are a different weight and are not converted here." };
    }
    let best = null;
    let bestLen = 0;
    for (const ing of INGREDIENTS) {
      for (const alias of ing.aliases) {
        if (clean.includes(alias) && alias.length > bestLen) {
          best = ing;
          bestLen = alias.length;
        }
      }
    }
    if (!best) return null;
    let method = best.defaultMethod || "default";
    if (best.id === "brown-sugar" && clean.includes("unpacked")) method = "unpacked";
    if (best.id === "powdered-sugar" && clean.includes("sifted") && !clean.includes("unsifted")) method = "sifted";
    return { ingredient: best, method };
  }

  const SMALL_SPOON_ITEMS = [
    "baking powder", "baking soda", "bicarbonate", "bicarb", "salt", "sea salt",
    "kosher salt", "fine salt", "vanilla", "vanilla extract", "cinnamon", "nutmeg",
    "yeast", "instant yeast", "active dry yeast", "espresso powder", "cream of tartar",
    "ginger", "cardamom", "cloves", "almond extract"
  ];

  const UNIT_REGEX = /^(cups?|c\.?|tablespoons?|tbsp\.?|tbs\.?|teaspoons?|tsp\.?|grams?|g\.?|ounces?|oz\.?|millilit(?:er|re)s?|ml\.?|sticks?)\b/i;

  function normalizeUnit(u) {
    const s = u.toLowerCase().replace(/\.$/, "");
    if (s === "cup" || s === "cups" || s === "c") return "cup";
    if (s === "tablespoon" || s === "tablespoons" || s === "tbsp" || s === "tbs") return "tbsp";
    if (s === "teaspoon" || s === "teaspoons" || s === "tsp") return "tsp";
    if (s === "gram" || s === "grams" || s === "g") return "g";
    if (s === "ounce" || s === "ounces" || s === "oz") return "oz";
    if (s === "ml" || s === "milliliter" || s === "milliliters" || s === "millilitre" || s === "millilitres") return "ml";
    if (s === "stick" || s === "sticks") return "stick";
    return null;
  }

  function parseRecipeLine(line) {
    const raw = String(line || "").trim();
    if (!raw) return null;

    const amtMatch = raw.match(/^(\d+\s+\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d*\s*[\u00bc\u00bd\u00be\u2153\u2154\u215b\u215c\u215d\u215e]|\d*\.?\d+)\s*(.*)$/);
    if (!amtMatch) {
      return { raw, amount: null, unit: null, ingredientId: null, name: raw, keepInSpoons: false, notConverted: true, note: "Not converted" };
    }
    const amount = parseAmount(amtMatch[1]);
    const rest = amtMatch[2].trim();
    if (!amount) {
      return { raw, amount: null, unit: null, ingredientId: null, name: raw, keepInSpoons: false, notConverted: true, note: "Not converted" };
    }

    const uMatch = rest.match(UNIT_REGEX);
    if (!uMatch) {
      return { raw, amount, unit: null, ingredientId: null, name: rest || raw, keepInSpoons: false, notConverted: true, note: "Not converted (kept as written)" };
    }
    const unit = normalizeUnit(uMatch[1]);
    const itemName = rest.slice(uMatch[0].length).replace(/^of\s+/i, "").trim();

    const lowerItem = itemName.toLowerCase();
    if ((unit === "tsp" || unit === "tbsp") && SMALL_SPOON_ITEMS.some((k) => lowerItem.includes(k))) {
      return {
        raw,
        amount,
        unit,
        ingredientId: null,
        name: itemName || raw,
        keepInSpoons: true,
        notConverted: false,
        note: "Kept in spoons"
      };
    }

    const matched = matchIngredientName(itemName);
    if (matched && matched.blocked) {
      return { raw, amount, unit, ingredientId: null, name: itemName, keepInSpoons: false, notConverted: true, note: matched.blocked };
    }
    if (!matched) {
      if (unit === "g" || unit === "oz") {
        return {
          raw,
          amount,
          unit,
          ingredientId: null,
          name: itemName || "Ingredient",
          keepInSpoons: false,
          notConverted: false,
          directWeight: true,
          note: unit === "g" ? "Already in grams" : "Converted from ounces"
        };
      }
      return { raw, amount, unit, ingredientId: null, name: itemName || raw, keepInSpoons: false, notConverted: true, note: "Not converted" };
    }

    return {
      raw,
      amount,
      unit,
      ingredientId: matched.ingredient.id,
      method: matched.method,
      name: itemName || matched.ingredient.shortName,
      keepInSpoons: false,
      notConverted: false,
      note: ""
    };
  }

  function parseRecipeText(text) {
    return String(text || "")
      .split(/\r?\n/)
      .map(parseRecipeLine)
      .filter(Boolean);
  }

  function evaluateRecipeRow(row, factor, systemId) {
    const safeFactor = Number.isFinite(factor) && factor > 0 ? factor : 1;
    if (row.notConverted || !row.amount) {
      return {
        ...row,
        scaledAmount: row.amount ? row.amount * safeFactor : null,
        baseGrams: null,
        scaledGrams: null,
        sourceNote: row.note || "Not converted"
      };
    }
    if (row.keepInSpoons) {
      return {
        ...row,
        scaledAmount: row.amount * safeFactor,
        baseGrams: null,
        scaledGrams: null,
        sourceNote: "Kept in spoons"
      };
    }
    if (row.directWeight) {
      const baseG = row.unit === "oz" ? row.amount * GRAMS_PER_OZ : row.amount;
      return {
        ...row,
        scaledAmount: row.amount * safeFactor,
        baseGrams: baseG,
        scaledGrams: baseG * safeFactor,
        sourceNote: row.note
      };
    }
    if (row.unit === "ml") {
      const sys = getSystem(systemId);
      const cups = row.amount / sys.cupMl;
      const baseConv = convertToGrams(cups, "cup", row.ingredientId, systemId, row.method);
      return {
        ...row,
        scaledAmount: row.amount * safeFactor,
        baseGrams: baseConv.grams,
        scaledGrams: baseConv.grams * safeFactor,
        sourceNote: baseConv.sourceLabel
      };
    }
    const baseConv = convertToGrams(row.amount, row.unit, row.ingredientId, systemId, row.method);
    return {
      ...row,
      scaledAmount: row.amount * safeFactor,
      baseGrams: baseConv.grams,
      scaledGrams: baseConv.grams * safeFactor,
      sourceNote: baseConv.sourceLabel
    };
  }

  function computeTargetWeightFactor(availableGrams, rowBaseGrams) {
    if (!Number.isFinite(availableGrams) || availableGrams <= 0) return null;
    if (!Number.isFinite(rowBaseGrams) || rowBaseGrams <= 0) return null;
    return availableGrams / rowBaseGrams;
  }

  function getDialRange(grams) {
    if (grams <= 500) return 500;
    if (grams <= 1000) return 1000;
    if (grams <= 2000) return 2000;
    return Math.ceil(grams / 1000) * 1000;
  }

  const SAMPLE_RECIPE_ROWS = [
    { amount: 2, unit: "cup", ingredientId: "ap-flour", method: "default", name: "All-purpose flour", keepInSpoons: false, notConverted: false },
    { amount: 1, unit: "cup", ingredientId: "granulated-sugar", method: "default", name: "Granulated sugar", keepInSpoons: false, notConverted: false },
    { amount: 0.5, unit: "cup", ingredientId: "butter", method: "default", name: "Butter", keepInSpoons: false, notConverted: false },
    { amount: 1, unit: "cup", ingredientId: "milk", method: "default", name: "Milk", keepInSpoons: false, notConverted: false },
    { amount: 2, unit: "tsp", ingredientId: null, method: "default", name: "Baking powder", keepInSpoons: true, notConverted: false, note: "Kept in spoons" },
    { amount: 0.5, unit: "tsp", ingredientId: null, method: "default", name: "Salt", keepInSpoons: true, notConverted: false, note: "Kept in spoons" }
  ];

  return {
    SYSTEMS,
    INGREDIENTS,
    SAMPLE_RECIPE_ROWS,
    GRAMS_PER_OZ,
    RATIO_LEGAL,
    RATIO_METRIC,
    getIngredient,
    getSystem,
    getAvailableMethods,
    resolveMethod,
    gramsPerCupInfo,
    convertToGrams,
    convertGramsToCups,
    formatGrams,
    formatOunces,
    formatCupsWithFraction,
    formatUnitAmount,
    cupWord,
    formatAmountClean,
    parseAmount,
    parseRecipeLine,
    parseRecipeText,
    evaluateRecipeRow,
    computeTargetWeightFactor,
    getDialRange
  };
});
