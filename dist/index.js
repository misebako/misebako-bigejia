// Built by misebako-bigejia build script. Zero runtime dependencies; sandbox-safe.
"use strict";
var __misebakoBigejiaPlugin = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/index.ts
  var index_exports = {};
  __export(index_exports, {
    default: () => setup
  });

  // src/config.ts
  var VALID_ROUNDING = /* @__PURE__ */ new Set(["store", "ceil", "half-up", "half-even", "floor"]);
  function readTrimmedString(value) {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  __name(readTrimmedString, "readTrimmedString");
  function readBoolean(value, fallback) {
    if (typeof value === "boolean") return value;
    if (value === "true") return true;
    if (value === "false") return false;
    return fallback;
  }
  __name(readBoolean, "readBoolean");
  function readNonNegativeInt(value, fallback) {
    const num = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
    if (!Number.isFinite(num) || num < 0) return fallback;
    return Math.trunc(num);
  }
  __name(readNonNegativeInt, "readNonNegativeInt");
  function readListSet(value, lowercase = false) {
    if (typeof value !== "string") return /* @__PURE__ */ new Set();
    const out = /* @__PURE__ */ new Set();
    for (const part of value.split(/[\n,]/)) {
      const clean = part.trim();
      if (!clean) continue;
      out.add(lowercase ? clean.toLowerCase() : clean);
    }
    return out;
  }
  __name(readListSet, "readListSet");
  function parseConfig(raw) {
    const roundingRaw = readTrimmedString(raw.cnyRoundingMode);
    const cnyRoundingMode = roundingRaw && VALID_ROUNDING.has(roundingRaw) ? roundingRaw : "store";
    return {
      storeName: readTrimmedString(raw.storeName),
      publicOrigin: readTrimmedString(raw.publicOrigin),
      fallbackCnyRate: readTrimmedString(raw.fallbackCnyRate),
      cnyRoundingMode,
      useSalePrice: readBoolean(raw.useSalePrice, true),
      includeManual: readBoolean(raw.includeManual, true),
      includeOutOfStock: readBoolean(raw.includeOutOfStock, true),
      backorderAsInStock: readBoolean(raw.backorderAsInStock, true),
      lowStockThreshold: readNonNegativeInt(raw.lowStockThreshold, 0),
      includeCategories: readListSet(raw.includeCategories, true),
      excludeCategories: readListSet(raw.excludeCategories, true),
      excludeSkuIds: readListSet(raw.excludeSkuIds, false)
    };
  }
  __name(parseConfig, "parseConfig");

  // src/money.ts
  var DECIMAL_RATE_RE = /^(?:0|[1-9]\d{0,9})(?:\.(\d{1,8}))?$/;
  var INTEGER_STRING_RE = /^\d{1,24}$/;
  var ZERO_DECIMAL_FALLBACK = /* @__PURE__ */ new Set(["BIF", "CLP", "DJF", "GNF", "ISK", "JPY", "KMF", "KRW", "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF"]);
  var THREE_DECIMAL_FALLBACK = /* @__PURE__ */ new Set(["BHD", "IQD", "JOD", "KWD", "LYD", "OMR", "TND"]);
  function currencyFractionDigits(currency) {
    const code = currency.toUpperCase();
    try {
      const digits = new Intl.NumberFormat("en-US", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits;
      if (typeof digits === "number" && Number.isInteger(digits) && digits >= 0 && digits <= 6) {
        return digits;
      }
    } catch {
    }
    if (ZERO_DECIMAL_FALLBACK.has(code)) return 0;
    if (THREE_DECIMAL_FALLBACK.has(code)) return 3;
    return 2;
  }
  __name(currencyFractionDigits, "currencyFractionDigits");
  function currencyScale(currency) {
    return 10n ** BigInt(currencyFractionDigits(currency));
  }
  __name(currencyScale, "currencyScale");
  function parseNonNegativeBigInt(raw) {
    if (!raw || !INTEGER_STRING_RE.test(raw)) return null;
    try {
      return BigInt(raw);
    } catch {
      return null;
    }
  }
  __name(parseNonNegativeBigInt, "parseNonNegativeBigInt");
  function parseRateToFactorE8(raw) {
    if (!raw) return null;
    const trimmed = raw.trim();
    const match = DECIMAL_RATE_RE.exec(trimmed);
    if (!match) return null;
    const [wholePart = "0"] = trimmed.split(".");
    const fracPart = (match[1] ?? "").padEnd(8, "0");
    const factor = BigInt(wholePart) * 100000000n + BigInt(fracPart);
    return factor > 0n ? factor : null;
  }
  __name(parseRateToFactorE8, "parseRateToFactorE8");
  function roundedRatio(numerator, denominator, mode) {
    const negative = numerator < 0n;
    const magnitude = negative ? -numerator : numerator;
    const quotient = magnitude / denominator;
    const remainder = magnitude % denominator;
    const up = mode === "floor" ? negative && remainder > 0n : mode === "ceil" ? !negative && remainder > 0n : remainder * 2n > denominator || remainder * 2n === denominator && (mode === "half-up" || quotient % 2n === 1n);
    return (negative ? -1n : 1n) * (quotient + (up ? 1n : 0n));
  }
  __name(roundedRatio, "roundedRatio");
  function convertMinorToCnyMinor(amountMinor, baseCurrency, fx) {
    if (amountMinor <= 0n) return null;
    if (baseCurrency.toUpperCase() === "CNY") return amountMinor;
    if (!fx || fx.factorE8 <= 0n) return null;
    const digits = Math.min(2, Math.max(0, Math.trunc(fx.digits)));
    const digitScale = 10n ** BigInt(digits);
    const rounded = roundedRatio(amountMinor * fx.factorE8 * digitScale, currencyScale(baseCurrency) * 100000000n, fx.mode);
    const converted = rounded * (100n / digitScale);
    return converted > 0n ? converted : null;
  }
  __name(convertMinorToCnyMinor, "convertMinorToCnyMinor");
  function cnyMinorToYuanNumber(cnyMinor) {
    const whole = cnyMinor / 100n;
    const cents = cnyMinor % 100n;
    return Number(`${whole}.${cents.toString().padStart(2, "0")}`);
  }
  __name(cnyMinorToYuanNumber, "cnyMinorToYuanNumber");

  // src/bigejia.ts
  var BIGEJIA_MAX_ITEMS = 500;
  var BIGEJIA_MAX_BYTES = 1024 * 1024;
  var LOCALE_PRIORITY = ["zh-CN", "zh-HK", "en-US"];
  var encoder = new TextEncoder();
  function pickLocalizedText(map, fallback) {
    if (map) {
      for (const locale of LOCALE_PRIORITY) {
        const value = map[locale]?.trim();
        if (value) return value;
      }
      for (const value of Object.values(map)) {
        const trimmed = value?.trim();
        if (trimmed) return trimmed;
      }
    }
    const fb = fallback?.trim();
    return fb || null;
  }
  __name(pickLocalizedText, "pickLocalizedText");
  function resolveItemTitle(item) {
    const productName = pickLocalizedText(item.productNames);
    const skuName = pickLocalizedText(item.titles, item.title);
    if (productName && skuName) {
      return productName === skuName ? productName : `${productName} - ${skuName}`;
    }
    return productName ?? skuName ?? item.id;
  }
  __name(resolveItemTitle, "resolveItemTitle");
  function resolveStoreName(payload, config) {
    if (config.storeName) return config.storeName;
    return pickLocalizedText(payload.store.names, "Misebako") ?? "Misebako";
  }
  __name(resolveStoreName, "resolveStoreName");
  function resolveHttpsOrigin(payload, config) {
    const candidate = config.publicOrigin ?? payload.store.publicOrigin;
    if (!candidate) return null;
    try {
      const parsed = new URL(candidate.trim());
      if (parsed.protocol !== "https:") return null;
      return parsed.origin;
    } catch {
      return null;
    }
  }
  __name(resolveHttpsOrigin, "resolveHttpsOrigin");
  function resolveCnyFx(payload, config) {
    if (payload.store.currency.toUpperCase() === "CNY") return null;
    const nowMs = Date.parse(payload.generatedAt);
    const hostRate = payload.fxRates.find((rate) => {
      if (rate.currency.toUpperCase() !== "CNY") return false;
      const expiresMs = Date.parse(rate.expiresAt);
      return Number.isFinite(expiresMs) && (!Number.isFinite(nowMs) || expiresMs > nowMs);
    });
    if (hostRate) {
      const factorE8 = parseNonNegativeBigInt(hostRate.factorE8);
      if (factorE8 && factorE8 > 0n) {
        const mode = config.cnyRoundingMode === "store" ? hostRate.rounding.mode : config.cnyRoundingMode;
        return { factorE8, mode, digits: hostRate.rounding.digits };
      }
    }
    const fallbackFactor = parseRateToFactorE8(config.fallbackCnyRate);
    if (fallbackFactor) {
      const mode = config.cnyRoundingMode === "store" ? "half-up" : config.cnyRoundingMode;
      return { factorE8: fallbackFactor, mode, digits: 2 };
    }
    return null;
  }
  __name(resolveCnyFx, "resolveCnyFx");
  function resolveStockFields(item, config) {
    if (item.stock === null) {
      return { status: "in_stock" };
    }
    const available = Math.max(0, Math.trunc(item.stock));
    if (available === 0) {
      if (item.allowBackorder && config.backorderAsInStock) {
        return { status: "in_stock" };
      }
      return { status: "out_of_stock", stock: 0 };
    }
    const lowStock = config.lowStockThreshold > 0 ? available <= config.lowStockThreshold : item.lowStock;
    const status = lowStock ? "low_stock" : "in_stock";
    return { status, stock: available };
  }
  __name(resolveStockFields, "resolveStockFields");
  function effectiveUnitMinor(item, config) {
    const base = parseNonNegativeBigInt(item.unitMinor);
    if (!base || base <= 0n) return null;
    if (config.useSalePrice && item.salePriceMinor) {
      const sale = parseNonNegativeBigInt(item.salePriceMinor);
      if (sale && sale > 0n && sale < base) return sale;
    }
    return base;
  }
  __name(effectiveUnitMinor, "effectiveUnitMinor");
  function statusSortOrder(status) {
    if (status === "in_stock") return 0;
    if (status === "low_stock") return 1;
    return 2;
  }
  __name(statusSortOrder, "statusSortOrder");
  function buildUrl(origin, urlPath) {
    const normalizedPath = urlPath.startsWith("/") ? urlPath : `/${urlPath}`;
    return `${origin}${normalizedPath}`;
  }
  __name(buildUrl, "buildUrl");
  function serializeWithinByteLimit(name, items) {
    let slice = items.length > BIGEJIA_MAX_ITEMS ? items.slice(0, BIGEJIA_MAX_ITEMS) : items;
    const makeFeed = /* @__PURE__ */ __name((list) => ({
      format: "bigejia.v1",
      name,
      currency: "CNY",
      items: list
    }), "makeFeed");
    let json = JSON.stringify(makeFeed(slice));
    if (encoder.encode(json).byteLength <= BIGEJIA_MAX_BYTES) {
      return { json, count: slice.length };
    }
    let low = 0;
    let high = slice.length;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      const candidate = JSON.stringify(makeFeed(slice.slice(0, mid)));
      if (encoder.encode(candidate).byteLength <= BIGEJIA_MAX_BYTES) {
        low = mid;
      } else {
        high = mid - 1;
      }
    }
    slice = slice.slice(0, low);
    json = JSON.stringify(makeFeed(slice));
    return { json, count: slice.length };
  }
  __name(serializeWithinByteLimit, "serializeWithinByteLimit");
  function generateBigejiaFeed(ctx, payload) {
    const config = parseConfig(ctx.config);
    const origin = resolveHttpsOrigin(payload, config);
    if (!origin) {
      return {
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: "public_https_origin_required" })
      };
    }
    const baseCurrency = payload.store.currency.toUpperCase();
    const fx = resolveCnyFx(payload, config);
    if (baseCurrency !== "CNY" && !fx) {
      return {
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: "cny_fx_rate_unavailable" })
      };
    }
    const ranked = [];
    for (const sku of payload.items) {
      if (sku.pricingMode !== "FIXED" || sku.priceUnavailable) continue;
      if (!config.includeManual && sku.fulfillmentMode === "MANUAL") continue;
      if (config.excludeSkuIds.has(sku.id)) continue;
      const cat = sku.categorySlug?.trim().toLowerCase() ?? "";
      if (config.includeCategories.size > 0 && (!cat || !config.includeCategories.has(cat))) continue;
      if (cat && config.excludeCategories.has(cat)) continue;
      const minor = effectiveUnitMinor(sku, config);
      if (!minor) continue;
      const cnyMinor = convertMinorToCnyMinor(minor, baseCurrency, fx);
      if (!cnyMinor || cnyMinor <= 0n) continue;
      const stockInfo = resolveStockFields(sku, config);
      if (!config.includeOutOfStock && stockInfo.status === "out_of_stock") continue;
      const entry = stockInfo.stock !== void 0 ? {
        id: sku.id,
        title: resolveItemTitle(sku),
        price: cnyMinorToYuanNumber(cnyMinor),
        status: stockInfo.status,
        stock: stockInfo.stock,
        url: buildUrl(origin, sku.urlPath)
      } : {
        id: sku.id,
        title: resolveItemTitle(sku),
        price: cnyMinorToYuanNumber(cnyMinor),
        status: stockInfo.status,
        url: buildUrl(origin, sku.urlPath)
      };
      ranked.push({
        item: entry,
        featuredRank: sku.featuredRank ?? Number.MAX_SAFE_INTEGER,
        variantRank: sku.variantRank
      });
    }
    ranked.sort((a, b) => {
      const statusDiff = statusSortOrder(a.item.status) - statusSortOrder(b.item.status);
      if (statusDiff !== 0) return statusDiff;
      if (a.featuredRank !== b.featuredRank) return a.featuredRank - b.featuredRank;
      if (a.variantRank !== b.variantRank) return a.variantRank - b.variantRank;
      return a.item.id.localeCompare(b.item.id);
    });
    const storeName = resolveStoreName(payload, config);
    const { json, count } = serializeWithinByteLimit(storeName, ranked.map((entry) => entry.item));
    const dropped = ranked.length - count;
    return {
      status: 200,
      contentType: "application/json",
      body: json,
      ...dropped > 0 ? { warnings: [`Dropped ${dropped} of ${ranked.length} items to fit the ${BIGEJIA_MAX_ITEMS}-item / 1 MiB limit`] } : {}
    };
  }
  __name(generateBigejiaFeed, "generateBigejiaFeed");

  // src/index.ts
  function setup(api) {
    api.on("feed:generate", generateBigejiaFeed);
  }
  __name(setup, "setup");
  return __toCommonJS(index_exports);
})();

export default function setup(api) {
  return __misebakoBigejiaPlugin.default(api);
}
