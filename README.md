# misebako-bigejia

External **Misebako** public feed plugin (`capabilities: ["feed"]`) that exports `/bigejia.json` (`bigejia.v1`) for [货名单 (hmd.ngo/apply)](https://hmd.ngo/apply).

## Features

- **Root Endpoint `/bigejia.json`**: Served via Misebako's `feed` capability (`feed:generate` hook) with host-side caching, `ETag` / `304`, and `HEAD` support.
- **CNY Currency & FX Conversion**:
  - Store base currency `CNY`: outputs exact yuan amounts (up to 2 decimals).
  - Non-`CNY` base currency (e.g., `USD`, `HKD`, `JPY`): converts via Misebako's unexpired `FxRate(CNY)` using exact BigInt arithmetic with the storefront's CNY rounding mode and decimal places (capped at 2, since prices are published in fen) (or an optional manual `fallbackCnyRate`).
  - Returns HTTP `503` if neither an unexpired host `CNY` FX rate nor `fallbackCnyRate` is configured—never publishes unconverted foreign prices as CNY.
- **Fixed-Price Filtering**: Automatically excludes dynamic-pricing (`INPUT` / `DYNAMIC`) SKUs, below-floor (`priceUnavailable`) SKUs, and zero-priced SKUs, while keeping fixed-price `DIRECT` top-up/subscription SKUs.
- **Chinese-First Titles**: Resolves `Product Name - SKU Name` with `zh-CN → zh-HK → en-US` fallback (deduplicating when product and SKU names match).
- **Accurate Stock Semantics**:
  - Finite inventory (`stock !== null`): emits integer `stock` and `in_stock` / `low_stock` / `out_of_stock`.
  - No explicit quota (`stock === null` for `DIRECT`, `MANUAL`, or unlimited supplier SKUs) or local backorder (`allowBackorder` at 0 stock): emits `in_stock` and **omits** the `stock` field.
- **Protocol Limits**: Enforces `https://` product URLs, maximum 500 items, and maximum 1 MiB UTF-8 payload size; items dropped to fit are reported in the plugin log.

## Development

```sh
pnpm install
pnpm run check
```

## Installation in Misebako

1. Requires Misebako `>=0.1.44` with Plugin API v3 (`feed` capability).
2. Install via **Admin → System → Plugin Center** (GitHub, ZIP upload, or local `plugins/misebako-bigejia` folder).
3. Configure optional filters (e.g., exclude non-subscription categories) and enable the plugin.
4. Verify `https://<your-domain>/bigejia.json` and submit your store URL at `https://hmd.ngo/apply`.
