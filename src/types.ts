export type RoundingMode = 'half-up' | 'half-even' | 'floor' | 'ceil'

export interface FeedStoreSnapshot {
  readonly currency: string
  readonly publicOrigin: string | null
  readonly names: Readonly<Record<'en-US' | 'zh-CN' | 'zh-HK', string>>
}

export interface FeedFxRateSnapshot {
  readonly currency: string
  readonly factorE8: string
  readonly rounding: {
    readonly digits: number
    readonly mode: RoundingMode
  }
  readonly expiresAt: string
}

export interface FeedCatalogItemSnapshot {
  readonly id: string
  readonly productId: string | null
  readonly productNames: Readonly<Record<string, string>> | null
  readonly title: string
  readonly titles: Readonly<Record<string, string>>
  readonly description: string
  readonly descriptions: Readonly<Record<string, string>>
  readonly categorySlug: string | null
  readonly urlPath: string
  readonly pricingMode: 'FIXED' | 'INPUT'
  readonly unitMinor: string | null
  readonly salePriceMinor: string | null
  readonly priceUnavailable: boolean
  readonly fulfillmentMode: 'REDEEM_CODE' | 'DIRECT' | 'MANUAL'
  readonly supplierFulfilled: boolean
  readonly stock: number | null
  readonly allowBackorder: boolean
  /** Host-computed: finite stock at or below the store's low-stock threshold. */
  readonly lowStock: boolean
  readonly featuredRank: number | null
  readonly variantRank: number
}

export interface FeedGeneratePayload {
  readonly path: string
  readonly generatedAt: string
  readonly store: FeedStoreSnapshot
  readonly fxRates: readonly FeedFxRateSnapshot[]
  readonly items: readonly FeedCatalogItemSnapshot[]
}

export interface FeedGenerateResult {
  readonly status?: 200 | 503
  readonly contentType?: 'application/json'
  readonly body: string
  readonly cacheSeconds?: number
  /** Logged by the host (max 5, 300 chars each); feed hooks cannot log themselves. */
  readonly warnings?: readonly string[]
}

export interface PluginContext {
  readonly pluginId: string
  readonly version: string
  readonly config: Readonly<Record<string, unknown>>
  readonly store: Readonly<{ currency: string; publicOrigin: string | null }>
}

export interface PluginHookMap {
  'feed:generate': (ctx: PluginContext, payload: FeedGeneratePayload) => FeedGenerateResult
}

export interface PluginHookApi {
  on<K extends keyof PluginHookMap>(hook: K, handler: PluginHookMap[K]): void
}

export type BigejiaStockStatus = 'in_stock' | 'low_stock' | 'out_of_stock'

export interface BigejiaItem {
  readonly id: string
  readonly title: string
  readonly price: number
  readonly status: BigejiaStockStatus
  readonly stock?: number
  readonly url: string
}

export interface BigejiaFeed {
  readonly format: 'bigejia.v1'
  readonly name: string
  readonly currency: 'CNY'
  readonly items: readonly BigejiaItem[]
}
