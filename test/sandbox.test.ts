import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import vm from 'node:vm'
import { describe, expect, it } from 'vitest'
import type { BigejiaFeed, FeedGeneratePayload, FeedGenerateResult, PluginContext } from '../src/types'

const distEntry = resolve(import.meta.dirname, '..', 'dist', 'index.js')

function loadInMisebakoSandbox() {
  const source = readFileSync(distEntry, 'utf8')
  const transformed = source
    .replace(/\bexport\s+default\b/, 'module.exports =')
    .replace(/\bexport\s+(async\s+)?function\s+setup\b/, 'module.exports.setup = $1function setup')
    .replace(/\bexport\s+const\s+setup\s*=/, 'module.exports.setup =')
  const code = `(function(exports,module){"use strict";\n${transformed}\n})(exports,module)`
  const mod: { exports: unknown } = { exports: {} }
  const noop = () => {}
  const realm = vm.createContext(
    {
      module: mod,
      exports: mod.exports,
      URL,
      URLSearchParams,
      TextEncoder,
      TextDecoder,
      atob,
      btoa,
      AbortController,
      AbortSignal,
      console: Object.freeze({ log: noop, info: noop, warn: noop, error: noop }),
    },
    { codeGeneration: { strings: false, wasm: false } },
  )
  new vm.Script(code, { filename: 'misebako-bigejia/dist/index.js' }).runInContext(realm)
  const setup = mod.exports as (api: { on: (name: string, fn: unknown) => void }) => void
  const hooks = new Map<string, (ctx: PluginContext, payload: FeedGeneratePayload) => FeedGenerateResult>()
  setup({ on: (name, fn) => hooks.set(name, fn as (ctx: PluginContext, payload: FeedGeneratePayload) => FeedGenerateResult) })
  return hooks
}

describe('built dist/index.js in Misebako restricted sandbox', () => {
  it('registers feed:generate and transforms a snapshot without Node globals', () => {
    const hooks = loadInMisebakoSandbox()
    expect([...hooks.keys()]).toEqual(['feed:generate'])

    const handler = hooks.get('feed:generate')!
    const result = handler(
      {
        pluginId: 'misebako-bigejia',
        version: '0.1.0',
        config: { storeName: '沙箱测试店' },
        store: { currency: 'USD', publicOrigin: 'https://shop.example.com' },
      },
      {
        path: '/bigejia.json',
        generatedAt: '2026-12-06T12:00:00.000Z',
        store: {
          currency: 'USD',
          publicOrigin: 'https://shop.example.com',
          names: { 'en-US': 'Shop', 'zh-CN': '小店', 'zh-HK': '小店' },
        },
        fxRates: [
          {
            currency: 'CNY',
            factorE8: '725000000',
            rounding: { digits: 2, mode: 'half-up' },
            expiresAt: '2026-12-07T00:00:00.000Z',
          },
        ],
        items: [
          {
            id: 'plus-1m',
            productId: 'chatgpt-plus',
            productNames: { 'en-US': 'ChatGPT Plus', 'zh-CN': 'ChatGPT Plus' },
            title: '1 Month',
            titles: { 'zh-CN': '1个月 直充' },
            description: '',
            descriptions: {},
            categorySlug: 'ai',
            urlPath: '/products/p/chatgpt-plus?sku=plus-1m',
            pricingMode: 'FIXED',
            unitMinor: '2000',
            salePriceMinor: null,
            priceUnavailable: false,
            fulfillmentMode: 'DIRECT',
            supplierFulfilled: true,
            stock: null,
            allowBackorder: false,
            lowStock: false,
            featuredRank: 1,
            variantRank: 1,
          },
        ],
      },
    )

    expect(result.status).toBe(200)
    const feed = JSON.parse(result.body) as BigejiaFeed
    expect(feed).toEqual({
      format: 'bigejia.v1',
      name: '沙箱测试店',
      currency: 'CNY',
      items: [
        {
          id: 'plus-1m',
          title: 'ChatGPT Plus - 1个月 直充',
          price: 145,
          status: 'in_stock',
          url: 'https://shop.example.com/products/p/chatgpt-plus?sku=plus-1m',
        },
      ],
    })
  })
})
