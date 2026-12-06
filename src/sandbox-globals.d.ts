// Ambient declarations for the restricted web globals injected by Misebako's isolated sandbox.
// Used only by tsconfig.json (src/) so src/ compiles with `types: []` (zero Node built-ins allowed).
declare class URL {
  constructor(input: string, base?: string)
  readonly protocol: string
  readonly origin: string
  readonly href: string
  readonly pathname: string
  readonly searchParams: URLSearchParams
  toString(): string
}

declare class URLSearchParams {
  constructor(init?: string | Record<string, string>)
  set(name: string, value: string): void
  get(name: string): string | null
  toString(): string
}

declare class TextEncoder {
  encode(input?: string): Uint8Array
}
