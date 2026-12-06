import type { RoundingMode } from './types'

export type CnyRoundingSetting = 'store' | RoundingMode

export interface BigejiaPluginConfig {
  readonly storeName: string | null
  readonly publicOrigin: string | null
  readonly fallbackCnyRate: string | null
  readonly cnyRoundingMode: CnyRoundingSetting
  readonly useSalePrice: boolean
  readonly includeManual: boolean
  readonly includeOutOfStock: boolean
  readonly backorderAsInStock: boolean
  readonly lowStockThreshold: number
  readonly includeCategories: ReadonlySet<string>
  readonly excludeCategories: ReadonlySet<string>
  readonly excludeSkuIds: ReadonlySet<string>
}

const VALID_ROUNDING: ReadonlySet<string> = new Set(['store', 'ceil', 'half-up', 'half-even', 'floor'])

function readTrimmedString(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function readBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  return fallback
}

function readNonNegativeInt(value: unknown, fallback: number): number {
  const num = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN
  if (!Number.isFinite(num) || num < 0) return fallback
  return Math.trunc(num)
}

function readListSet(value: unknown, lowercase = false): ReadonlySet<string> {
  if (typeof value !== 'string') return new Set()
  const out = new Set<string>()
  for (const part of value.split(/[\n,]/)) {
    const clean = part.trim()
    if (!clean) continue
    out.add(lowercase ? clean.toLowerCase() : clean)
  }
  return out
}

export function parseConfig(raw: Readonly<Record<string, unknown>>): BigejiaPluginConfig {
  const roundingRaw = readTrimmedString(raw.cnyRoundingMode)
  const cnyRoundingMode: CnyRoundingSetting = roundingRaw && VALID_ROUNDING.has(roundingRaw)
    ? (roundingRaw as CnyRoundingSetting)
    : 'store'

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
    excludeSkuIds: readListSet(raw.excludeSkuIds, false),
  }
}
