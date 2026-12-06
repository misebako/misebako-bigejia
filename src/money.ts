import type { RoundingMode } from './types'

const DECIMAL_RATE_RE = /^(?:0|[1-9]\d{0,9})(?:\.(\d{1,8}))?$/
const INTEGER_STRING_RE = /^\d{1,24}$/
const ZERO_DECIMAL_FALLBACK = new Set(['BIF', 'CLP', 'DJF', 'GNF', 'ISK', 'JPY', 'KMF', 'KRW', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF'])
const THREE_DECIMAL_FALLBACK = new Set(['BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND'])

export function currencyFractionDigits(currency: string): number {
  const code = currency.toUpperCase()
  try {
    const digits = new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits
    if (typeof digits === 'number' && Number.isInteger(digits) && digits >= 0 && digits <= 6) {
      return digits
    }
  } catch {
    // Fall back to static table if Intl does not recognize the currency code
  }
  if (ZERO_DECIMAL_FALLBACK.has(code)) return 0
  if (THREE_DECIMAL_FALLBACK.has(code)) return 3
  return 2
}

export function currencyScale(currency: string): bigint {
  return 10n ** BigInt(currencyFractionDigits(currency))
}

export function parseNonNegativeBigInt(raw: string | null | undefined): bigint | null {
  if (!raw || !INTEGER_STRING_RE.test(raw)) return null
  try {
    return BigInt(raw)
  } catch {
    return null
  }
}

export function parseRateToFactorE8(raw: string | null | undefined): bigint | null {
  if (!raw) return null
  const trimmed = raw.trim()
  const match = DECIMAL_RATE_RE.exec(trimmed)
  if (!match) return null
  const [wholePart = '0'] = trimmed.split('.')
  const fracPart = (match[1] ?? '').padEnd(8, '0')
  const factor = BigInt(wholePart) * 100_000_000n + BigInt(fracPart)
  return factor > 0n ? factor : null
}

export function roundedRatio(numerator: bigint, denominator: bigint, mode: RoundingMode): bigint {
  const negative = numerator < 0n
  const magnitude = negative ? -numerator : numerator
  const quotient = magnitude / denominator
  const remainder = magnitude % denominator
  const up = mode === 'floor'
    ? negative && remainder > 0n
    : mode === 'ceil'
      ? !negative && remainder > 0n
      : remainder * 2n > denominator || (remainder * 2n === denominator && (mode === 'half-up' || quotient % 2n === 1n))
  return (negative ? -1n : 1n) * (quotient + (up ? 1n : 0n))
}

export interface CnyConversion {
  readonly factorE8: bigint
  readonly mode: RoundingMode
  /** Decimal places the storefront rounds CNY to; feed prices are fen, so this is clamped to 0..2. */
  readonly digits: number
}

/**
 * Converts a base-currency minor amount to CNY fen, rounding to `fx.digits` decimals exactly as the
 * storefront displays it (`roundedRatio(amount * factorE8 * 10^digits, scale * 1e8, mode)`), then
 * rescaling to fen.
 */
export function convertMinorToCnyMinor(
  amountMinor: bigint,
  baseCurrency: string,
  fx: CnyConversion | null,
): bigint | null {
  if (amountMinor <= 0n) return null
  if (baseCurrency.toUpperCase() === 'CNY') return amountMinor
  if (!fx || fx.factorE8 <= 0n) return null
  const digits = Math.min(2, Math.max(0, Math.trunc(fx.digits)))
  const digitScale = 10n ** BigInt(digits)
  const rounded = roundedRatio(amountMinor * fx.factorE8 * digitScale, currencyScale(baseCurrency) * 100_000_000n, fx.mode)
  const converted = rounded * (100n / digitScale)
  return converted > 0n ? converted : null
}

export function cnyMinorToYuanNumber(cnyMinor: bigint): number {
  const whole = cnyMinor / 100n
  const cents = cnyMinor % 100n
  return Number(`${whole}.${cents.toString().padStart(2, '0')}`)
}
