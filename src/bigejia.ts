import { parseConfig, type BigejiaPluginConfig } from './config'
import {
  cnyMinorToYuanNumber,
  convertMinorToCnyMinor,
  parseNonNegativeBigInt,
  parseRateToFactorE8,
  type CnyConversion,
} from './money'
import type {
  BigejiaFeed,
  BigejiaItem,
  BigejiaStockStatus,
  FeedCatalogItemSnapshot,
  FeedGeneratePayload,
  FeedGenerateResult,
  PluginContext,
} from './types'

export const BIGEJIA_MAX_ITEMS = 500
export const BIGEJIA_MAX_BYTES = 1024 * 1024

const LOCALE_PRIORITY = ['zh-CN', 'zh-HK', 'en-US'] as const
const encoder = new TextEncoder()

function pickLocalizedText(
  map: Readonly<Record<string, string>> | null | undefined,
  fallback?: string | null,
): string | null {
  if (map) {
    for (const locale of LOCALE_PRIORITY) {
      const value = map[locale]?.trim()
      if (value) return value
    }
    for (const value of Object.values(map)) {
      const trimmed = value?.trim()
      if (trimmed) return trimmed
    }
  }
  const fb = fallback?.trim()
  return fb || null
}

export function resolveItemTitle(item: Pick<FeedCatalogItemSnapshot, 'id' | 'productNames' | 'titles' | 'title'>): string {
  const productName = pickLocalizedText(item.productNames)
  const skuName = pickLocalizedText(item.titles, item.title)
  if (productName && skuName) {
    return productName === skuName ? productName : `${productName} - ${skuName}`
  }
  return productName ?? skuName ?? item.id
}

export function resolveStoreName(payload: FeedGeneratePayload, config: BigejiaPluginConfig): string {
  if (config.storeName) return config.storeName
  return pickLocalizedText(payload.store.names, 'Misebako') ?? 'Misebako'
}

export function resolveHttpsOrigin(payload: FeedGeneratePayload, config: BigejiaPluginConfig): string | null {
  const candidate = config.publicOrigin ?? payload.store.publicOrigin
  if (!candidate) return null
  try {
    const parsed = new URL(candidate.trim())
    if (parsed.protocol !== 'https:') return null
    return parsed.origin
  } catch {
    return null
  }
}

/** CNY conversion for a non-CNY store, or `null` when none is available. CNY stores need no conversion. */
export function resolveCnyFx(
  payload: FeedGeneratePayload,
  config: BigejiaPluginConfig,
): CnyConversion | null {
  if (payload.store.currency.toUpperCase() === 'CNY') return null

  const nowMs = Date.parse(payload.generatedAt)
  const hostRate = payload.fxRates.find(rate => {
    if (rate.currency.toUpperCase() !== 'CNY') return false
    const expiresMs = Date.parse(rate.expiresAt)
    return Number.isFinite(expiresMs) && (!Number.isFinite(nowMs) || expiresMs > nowMs)
  })

  if (hostRate) {
    const factorE8 = parseNonNegativeBigInt(hostRate.factorE8)
    if (factorE8 && factorE8 > 0n) {
      const mode = config.cnyRoundingMode === 'store' ? hostRate.rounding.mode : config.cnyRoundingMode
      return { factorE8, mode, digits: hostRate.rounding.digits }
    }
  }

  const fallbackFactor = parseRateToFactorE8(config.fallbackCnyRate)
  if (fallbackFactor) {
    const mode = config.cnyRoundingMode === 'store' ? 'half-up' : config.cnyRoundingMode
    return { factorE8: fallbackFactor, mode, digits: 2 }
  }

  return null
}

function resolveStockFields(
  item: FeedCatalogItemSnapshot,
  config: BigejiaPluginConfig,
): { status: BigejiaStockStatus; stock?: number } {
  // No explicit finite inventory quota (DIRECT, MANUAL, or unlimited supplier REDEEM_CODE)
  if (item.stock === null) {
    return { status: 'in_stock' }
  }

  const available = Math.max(0, Math.trunc(item.stock))
  if (available === 0) {
    if (item.allowBackorder && config.backorderAsInStock) {
      return { status: 'in_stock' }
    }
    return { status: 'out_of_stock', stock: 0 }
  }

  const lowStock = config.lowStockThreshold > 0 ? available <= config.lowStockThreshold : item.lowStock
  const status: BigejiaStockStatus = lowStock ? 'low_stock' : 'in_stock'
  return { status, stock: available }
}

function effectiveUnitMinor(item: FeedCatalogItemSnapshot, config: BigejiaPluginConfig): bigint | null {
  const base = parseNonNegativeBigInt(item.unitMinor)
  if (!base || base <= 0n) return null
  if (config.useSalePrice && item.salePriceMinor) {
    const sale = parseNonNegativeBigInt(item.salePriceMinor)
    if (sale && sale > 0n && sale < base) return sale
  }
  return base
}

function statusSortOrder(status: BigejiaStockStatus): number {
  if (status === 'in_stock') return 0
  if (status === 'low_stock') return 1
  return 2
}

function buildUrl(origin: string, urlPath: string): string {
  const normalizedPath = urlPath.startsWith('/') ? urlPath : `/${urlPath}`
  return `${origin}${normalizedPath}`
}

function serializeWithinByteLimit(name: string, items: readonly BigejiaItem[]): { json: string; count: number } {
  let slice = items.length > BIGEJIA_MAX_ITEMS ? items.slice(0, BIGEJIA_MAX_ITEMS) : items
  const makeFeed = (list: readonly BigejiaItem[]): BigejiaFeed => ({
    format: 'bigejia.v1',
    name,
    currency: 'CNY',
    items: list,
  })

  let json = JSON.stringify(makeFeed(slice))
  if (encoder.encode(json).byteLength <= BIGEJIA_MAX_BYTES) {
    return { json, count: slice.length }
  }

  // Binary search the maximum prefix that fits within 1 MiB UTF-8
  let low = 0
  let high = slice.length
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    const candidate = JSON.stringify(makeFeed(slice.slice(0, mid)))
    if (encoder.encode(candidate).byteLength <= BIGEJIA_MAX_BYTES) {
      low = mid
    } else {
      high = mid - 1
    }
  }
  slice = slice.slice(0, low)
  json = JSON.stringify(makeFeed(slice))
  return { json, count: slice.length }
}

export function generateBigejiaFeed(ctx: PluginContext, payload: FeedGeneratePayload): FeedGenerateResult {
  const config = parseConfig(ctx.config)

  const origin = resolveHttpsOrigin(payload, config)
  if (!origin) {
    return {
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'public_https_origin_required' }),
    }
  }

  const baseCurrency = payload.store.currency.toUpperCase()
  const fx = resolveCnyFx(payload, config)
  if (baseCurrency !== 'CNY' && !fx) {
    return {
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'cny_fx_rate_unavailable' }),
    }
  }

  interface RankedEntry {
    item: BigejiaItem
    featuredRank: number
    variantRank: number
  }

  const ranked: RankedEntry[] = []

  for (const sku of payload.items) {
    // 1. Filter out non-fixed-price and unavailable fixed-price items
    if (sku.pricingMode !== 'FIXED' || sku.priceUnavailable) continue

    // 2. Category / SKU / fulfillment mode filters
    if (!config.includeManual && sku.fulfillmentMode === 'MANUAL') continue
    if (config.excludeSkuIds.has(sku.id)) continue

    const cat = sku.categorySlug?.trim().toLowerCase() ?? ''
    if (config.includeCategories.size > 0 && (!cat || !config.includeCategories.has(cat))) continue
    if (cat && config.excludeCategories.has(cat)) continue

    // 3. Price & CNY FX conversion
    const minor = effectiveUnitMinor(sku, config)
    if (!minor) continue
    const cnyMinor = convertMinorToCnyMinor(minor, baseCurrency, fx)
    if (!cnyMinor || cnyMinor <= 0n) continue

    // 4. Stock & status mapping (omit `stock` when no explicit quota exists)
    const stockInfo = resolveStockFields(sku, config)
    if (!config.includeOutOfStock && stockInfo.status === 'out_of_stock') continue

    const entry: BigejiaItem = stockInfo.stock !== undefined
      ? {
          id: sku.id,
          title: resolveItemTitle(sku),
          price: cnyMinorToYuanNumber(cnyMinor),
          status: stockInfo.status,
          stock: stockInfo.stock,
          url: buildUrl(origin, sku.urlPath),
        }
      : {
          id: sku.id,
          title: resolveItemTitle(sku),
          price: cnyMinorToYuanNumber(cnyMinor),
          status: stockInfo.status,
          url: buildUrl(origin, sku.urlPath),
        }

    ranked.push({
      item: entry,
      featuredRank: sku.featuredRank ?? Number.MAX_SAFE_INTEGER,
      variantRank: sku.variantRank,
    })
  }

  ranked.sort((a, b) => {
    const statusDiff = statusSortOrder(a.item.status) - statusSortOrder(b.item.status)
    if (statusDiff !== 0) return statusDiff
    if (a.featuredRank !== b.featuredRank) return a.featuredRank - b.featuredRank
    if (a.variantRank !== b.variantRank) return a.variantRank - b.variantRank
    return a.item.id.localeCompare(b.item.id)
  })

  const storeName = resolveStoreName(payload, config)
  const { json, count } = serializeWithinByteLimit(storeName, ranked.map(entry => entry.item))
  const dropped = ranked.length - count

  return {
    status: 200,
    contentType: 'application/json',
    body: json,
    ...(dropped > 0
      ? { warnings: [`Dropped ${dropped} of ${ranked.length} items to fit the ${BIGEJIA_MAX_ITEMS}-item / 1 MiB limit`] }
      : {}),
  }
}
