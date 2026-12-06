import { describe, expect, it } from 'vitest'
import { BIGEJIA_MAX_BYTES, BIGEJIA_MAX_ITEMS, generateBigejiaFeed, resolveItemTitle } from '../src/bigejia'
import type { BigejiaFeed, FeedCatalogItemSnapshot, FeedGeneratePayload, PluginContext } from '../src/types'

function makeCtx(config: Record<string, unknown> = {}, currency = 'USD'): PluginContext {
  return {
    pluginId: 'misebako-bigejia',
    version: '0.1.0',
    config,
    store: { currency, publicOrigin: 'https://shop.example.com' },
  }
}

function makeItem(overrides: Partial<FeedCatalogItemSnapshot> = {}): FeedCatalogItemSnapshot {
  return {
    id: 'plus-1m',
    productId: 'chatgpt-plus',
    productNames: { 'en-US': 'ChatGPT Plus', 'zh-CN': 'ChatGPT Plus 会员', 'zh-HK': 'ChatGPT Plus 會員' },
    title: '1 Month Direct',
    titles: { 'en-US': '1 Month Direct', 'zh-CN': '1个月 直充', 'zh-HK': '1個月 直充' },
    description: 'Direct recharge',
    descriptions: {},
    categorySlug: 'ai-subscriptions',
    urlPath: '/products/p/chatgpt-plus?sku=plus-1m',
    pricingMode: 'FIXED',
    unitMinor: '12800',
    salePriceMinor: null,
    priceUnavailable: false,
    fulfillmentMode: 'DIRECT',
    supplierFulfilled: true,
    stock: null,
    allowBackorder: false,
    lowStock: false,
    featuredRank: 1,
    variantRank: 1,
    ...overrides,
  }
}

function makePayload(overrides: Partial<FeedGeneratePayload> = {}): FeedGeneratePayload {
  return {
    path: '/bigejia.json',
    generatedAt: '2026-12-06T12:00:00.000Z',
    store: {
      currency: 'CNY',
      publicOrigin: 'https://shop.example.com',
      names: { 'en-US': 'My Shop', 'zh-CN': '我的小店', 'zh-HK': '我的小店' },
    },
    fxRates: [],
    items: [makeItem()],
    ...overrides,
  }
}

describe('generateBigejiaFeed', () => {
  it('formats CNY native store items, prefers zh-CN Product - SKU title, and omits stock when unlimited', () => {
    const res = generateBigejiaFeed(makeCtx({}, 'CNY'), makePayload({
      items: [
        makeItem({ id: 'plus-1m', unitMinor: '12800', stock: null, fulfillmentMode: 'DIRECT' }),
        makeItem({
          id: 'claude-pro',
          productId: 'claude',
          productNames: { 'en-US': 'Claude Pro', 'zh-HK': 'Claude Pro 會員' },
          title: '1 Month',
          titles: { 'zh-HK': '1個月' },
          unitMinor: '15050',
          fulfillmentMode: 'REDEEM_CODE',
          supplierFulfilled: false,
          stock: 3,
          lowStock: true,
          urlPath: '/products/p/claude?sku=claude-pro',
          variantRank: 2,
        }),
      ],
    }))

    expect(res.status).toBe(200)
    const feed = JSON.parse(res.body) as BigejiaFeed
    expect(feed).toEqual({
      format: 'bigejia.v1',
      name: '我的小店',
      currency: 'CNY',
      items: [
        {
          id: 'plus-1m',
          title: 'ChatGPT Plus 会员 - 1个月 直充',
          price: 128,
          status: 'in_stock',
          url: 'https://shop.example.com/products/p/chatgpt-plus?sku=plus-1m',
        },
        {
          id: 'claude-pro',
          title: 'Claude Pro 會員 - 1個月',
          price: 150.5,
          status: 'low_stock',
          stock: 3,
          url: 'https://shop.example.com/products/p/claude?sku=claude-pro',
        },
      ],
    })
    expect(Object.hasOwn(feed.items[0]!, 'stock')).toBe(false)
    expect(Object.hasOwn(feed.items[1]!, 'stock')).toBe(true)
  })

  it('deduplicates title when product name equals SKU name and falls back cleanly for standalone SKUs', () => {
    expect(resolveItemTitle(makeItem({
      productNames: { 'zh-CN': 'Claude Pro' },
      titles: { 'zh-CN': 'Claude Pro' },
      title: 'Claude Pro',
    }))).toBe('Claude Pro')

    expect(resolveItemTitle(makeItem({
      productId: null,
      productNames: null,
      titles: {},
      title: 'Standalone Offer',
    }))).toBe('Standalone Offer')
  })

  it('converts USD and JPY base currencies to CNY using unexpired host FX rate and rounding settings', () => {
    const usdPayload = makePayload({
      store: {
        currency: 'USD',
        publicOrigin: 'https://shop.example.com',
        names: { 'en-US': 'USD Shop', 'zh-CN': '美元店', 'zh-HK': '美元店' },
      },
      fxRates: [
        {
          currency: 'CNY',
          factorE8: '723450000', // 7.2345
          rounding: { digits: 2, mode: 'half-up' },
          expiresAt: '2026-12-07T00:00:00.000Z',
        },
      ],
      items: [makeItem({ unitMinor: '2000' })], // $20.00 * 7.2345 = 144.69
    })

    const usdRes = generateBigejiaFeed(makeCtx(), usdPayload)
    expect(usdRes.status).toBe(200)
    expect((JSON.parse(usdRes.body) as BigejiaFeed).items[0]!.price).toBe(144.69)

    // Override rounding to ceil for $1.00 * 7.2345 = 7.2345 -> 7.24
    const ceilRes = generateBigejiaFeed(
      makeCtx({ cnyRoundingMode: 'ceil' }),
      { ...usdPayload, items: [makeItem({ unitMinor: '100' })] },
    )
    expect((JSON.parse(ceilRes.body) as BigejiaFeed).items[0]!.price).toBe(7.24)

    // 0-decimal JPY base currency: 1000 JPY * 0.0485 = 48.5 CNY
    const jpyPayload = makePayload({
      store: {
        currency: 'JPY',
        publicOrigin: 'https://shop.example.com',
        names: { 'en-US': 'JP Shop', 'zh-CN': '日元店', 'zh-HK': '日元店' },
      },
      fxRates: [
        {
          currency: 'CNY',
          factorE8: '4850000', // 0.0485
          rounding: { digits: 2, mode: 'half-up' },
          expiresAt: '2026-12-07T00:00:00.000Z',
        },
      ],
      items: [makeItem({ unitMinor: '1000' })],
    })
    const jpyRes = generateBigejiaFeed(makeCtx({}, 'JPY'), jpyPayload)
    expect((JSON.parse(jpyRes.body) as BigejiaFeed).items[0]!.price).toBe(48.5)

    // Store shows CNY with 0 decimals: the feed must match the storefront (144.69 -> 145), not keep fen
    const wholeYuan = generateBigejiaFeed(makeCtx(), {
      ...usdPayload,
      fxRates: [{ ...usdPayload.fxRates[0]!, rounding: { digits: 0, mode: 'half-up' } }],
    })
    expect((JSON.parse(wholeYuan.body) as BigejiaFeed).items[0]!.price).toBe(145)
  })

  it('uses the host low-stock flag unless the plugin overrides the threshold', () => {
    const payload = makePayload({
      items: [
        makeItem({ id: 'flagged', stock: 8, lowStock: true, fulfillmentMode: 'REDEEM_CODE' }),
        makeItem({ id: 'plenty', stock: 8, lowStock: false, fulfillmentMode: 'REDEEM_CODE' }),
      ],
    })
    const host = JSON.parse(generateBigejiaFeed(makeCtx({}, 'CNY'), payload).body) as BigejiaFeed
    expect(host.items.map(i => [i.id, i.status])).toEqual([['plenty', 'in_stock'], ['flagged', 'low_stock']])
    const override = JSON.parse(generateBigejiaFeed(makeCtx({ lowStockThreshold: 10 }, 'CNY'), payload).body) as BigejiaFeed
    expect(override.items.every(i => i.status === 'low_stock')).toBe(true)
  })

  it('returns 503 when base currency is not CNY and FX rate is missing or expired, unless fallbackCnyRate is set', () => {
    const expiredPayload = makePayload({
      store: {
        currency: 'USD',
        publicOrigin: 'https://shop.example.com',
        names: { 'en-US': 'USD Shop', 'zh-CN': '美元店', 'zh-HK': '美元店' },
      },
      fxRates: [
        {
          currency: 'CNY',
          factorE8: '720000000',
          rounding: { digits: 2, mode: 'half-up' },
          expiresAt: '2026-12-06T11:59:59.000Z',
        },
      ],
      items: [makeItem({ unitMinor: '2000' })],
    })

    const noFallback = generateBigejiaFeed(makeCtx(), expiredPayload)
    expect(noFallback.status).toBe(503)
    expect(JSON.parse(noFallback.body)).toEqual({ error: 'cny_fx_rate_unavailable' })

    const withFallback = generateBigejiaFeed(makeCtx({ fallbackCnyRate: '7.3' }), expiredPayload)
    expect(withFallback.status).toBe(200)
    expect((JSON.parse(withFallback.body) as BigejiaFeed).items[0]!.price).toBe(146)
  })

  it('filters out dynamic pricing, priceUnavailable, zero-price, manual (when disabled), and excluded categories/SKUs', () => {
    const res = generateBigejiaFeed(
      makeCtx({
        includeManual: false,
        excludeCategories: 'accounts, kyc',
        excludeSkuIds: 'skip-me',
      }, 'CNY'),
      makePayload({
        items: [
          makeItem({ id: 'fixed-ok', pricingMode: 'FIXED', unitMinor: '9900' }),
          makeItem({ id: 'dynamic-skip', pricingMode: 'INPUT', unitMinor: null }),
          makeItem({ id: 'floor-skip', pricingMode: 'FIXED', unitMinor: '9900', priceUnavailable: true }),
          makeItem({ id: 'zero-skip', pricingMode: 'FIXED', unitMinor: '0' }),
          makeItem({ id: 'manual-skip', fulfillmentMode: 'MANUAL', unitMinor: '5000' }),
          makeItem({ id: 'cat-skip', categorySlug: 'accounts', unitMinor: '5000' }),
          makeItem({ id: 'skip-me', unitMinor: '5000' }),
        ],
      }),
    )

    const feed = JSON.parse(res.body) as BigejiaFeed
    expect(feed.items.map(i => i.id)).toEqual(['fixed-ok'])
  })

  it('handles sale prices, backorder omission, stock thresholds, and out_of_stock toggle', () => {
    const payload = makePayload({
      items: [
        makeItem({ id: 'on-sale', unitMinor: '12800', salePriceMinor: '10800', stock: 10, fulfillmentMode: 'REDEEM_CODE' }),
        makeItem({ id: 'backorder', unitMinor: '8800', stock: 0, allowBackorder: true, fulfillmentMode: 'REDEEM_CODE', supplierFulfilled: false }),
        makeItem({ id: 'sold-out', unitMinor: '9800', stock: 0, allowBackorder: false, fulfillmentMode: 'REDEEM_CODE', supplierFulfilled: false }),
      ],
    })

    const defaultRes = JSON.parse(generateBigejiaFeed(makeCtx({}, 'CNY'), payload).body) as BigejiaFeed
    expect(defaultRes.items.find(i => i.id === 'on-sale')).toMatchObject({ price: 108, status: 'in_stock', stock: 10 })
    const backorderItem = defaultRes.items.find(i => i.id === 'backorder')!
    expect(backorderItem.status).toBe('in_stock')
    expect(Object.hasOwn(backorderItem, 'stock')).toBe(false)
    expect(defaultRes.items.find(i => i.id === 'sold-out')).toMatchObject({ status: 'out_of_stock', stock: 0 })

    const noSaleNoOos = JSON.parse(
      generateBigejiaFeed(makeCtx({ useSalePrice: false, includeOutOfStock: false, backorderAsInStock: false }, 'CNY'), payload).body,
    ) as BigejiaFeed
    expect(noSaleNoOos.items.map(i => i.id)).toEqual(['on-sale'])
    expect(noSaleNoOos.items[0]!.price).toBe(128)
  })

  it('requires an https origin and enforces the 500-item and 1 MiB limits', () => {
    const httpRes = generateBigejiaFeed(
      makeCtx({}, 'CNY'),
      makePayload({
        store: {
          currency: 'CNY',
          publicOrigin: 'http://localhost:3000',
          names: { 'en-US': 'Local', 'zh-CN': '本地', 'zh-HK': '本地' },
        },
      }),
    )
    expect(httpRes.status).toBe(503)
    expect(JSON.parse(httpRes.body)).toEqual({ error: 'public_https_origin_required' })

    const manyItems = Array.from({ length: 550 }, (_, idx) =>
      makeItem({ id: `sku-${String(idx).padStart(4, '0')}`, variantRank: idx }),
    )
    const capRes = generateBigejiaFeed(makeCtx({}, 'CNY'), makePayload({ items: manyItems }))
    const capFeed = JSON.parse(capRes.body) as BigejiaFeed
    expect(capFeed.items.length).toBe(BIGEJIA_MAX_ITEMS)
    expect(capRes.warnings).toEqual([`Dropped 50 of 550 items to fit the ${BIGEJIA_MAX_ITEMS}-item / 1 MiB limit`])
    expect(Buffer.byteLength(capRes.body, 'utf8')).toBeLessThanOrEqual(BIGEJIA_MAX_BYTES)

    // Oversized titles force byte-limit truncation below 1 MiB
    const hugeTitle = '超'.repeat(2000) // ~6000 bytes each
    const hugeItems = Array.from({ length: 300 }, (_, idx) =>
      makeItem({
        id: `big-${idx}`,
        productId: null,
        productNames: null,
        titles: { 'zh-CN': hugeTitle },
        title: hugeTitle,
        variantRank: idx,
      }),
    )
    const byteRes = generateBigejiaFeed(makeCtx({}, 'CNY'), makePayload({ items: hugeItems }))
    expect(Buffer.byteLength(byteRes.body, 'utf8')).toBeLessThanOrEqual(BIGEJIA_MAX_BYTES)
    const byteFeed = JSON.parse(byteRes.body) as BigejiaFeed
    expect(byteFeed.items.length).toBeGreaterThan(0)
    expect(byteFeed.items.length).toBeLessThan(300)
    expect(byteRes.warnings).toHaveLength(1)
    expect(httpRes.warnings).toBeUndefined()
  })
})
