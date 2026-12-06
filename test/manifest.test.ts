import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const manifestPath = resolve(import.meta.dirname, '..', 'plugin.json')
const pkgPath = resolve(import.meta.dirname, '..', 'package.json')

describe('plugin.json manifest', () => {
  it('declares valid v3 feed plugin metadata aligned with package.json', () => {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))

    expect(manifest.id).toBe('misebako-bigejia')
    expect(manifest.version).toBe(pkg.version)
    expect(manifest.apiVersion).toBe(3)
    expect(manifest.entry).toBe('dist/index.js')
    expect(manifest.capabilities).toEqual(['feed'])
    expect(manifest.feed).toEqual({
      path: '/bigejia.json',
      contentType: 'application/json',
      cacheSeconds: 30,
    })
    expect(Array.isArray(manifest.configSchema)).toBe(true)
    expect(manifest.configSchema.length).toBeGreaterThan(0)
  })
})
