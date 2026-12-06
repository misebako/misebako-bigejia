import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as esbuild from 'esbuild'

const __dirname = dirname(fileURLToPath(import.meta.url))
const rootDir = resolve(__dirname, '..')
const entryPoint = resolve(rootDir, 'src/index.ts')
const outFile = resolve(rootDir, 'dist/index.js')

const result = await esbuild.build({
  entryPoints: [entryPoint],
  bundle: true,
  write: false,
  format: 'iife',
  globalName: '__misebakoBigejiaPlugin',
  platform: 'neutral',
  target: ['es2022'],
  mainFields: ['module', 'main'],
  minify: false,
  keepNames: true,
  legalComments: 'none',
})

if (!result.outputFiles || result.outputFiles.length !== 1) {
  throw new Error('Expected exactly one esbuild output file')
}

const bundleBody = result.outputFiles[0].text.trim()

const finalSource = [
  '// Built by misebako-bigejia build script. Zero runtime dependencies; sandbox-safe.',
  bundleBody,
  '',
  'export default function setup(api) {',
  '  return __misebakoBigejiaPlugin.default(api);',
  '}',
  '',
].join('\n')

const forbiddenPatterns = [
  { name: 'import statement', re: /^\s*import\s+/m },
  { name: 'require call', re: /\brequire\s*\(/ },
  { name: 'node: specifier', re: /['"]node:/ },
  { name: 'process access', re: /\bprocess\./ },
  { name: 'Buffer global', re: /\bBuffer\./ },
  { name: 'setTimeout/setInterval', re: /\b(?:setTimeout|setInterval|setImmediate)\s*\(/ },
  { name: 'eval/new Function', re: /\beval\s*\(|\bnew\s+Function\s*\(/ },
]

for (const check of forbiddenPatterns) {
  if (check.re.test(finalSource)) {
    throw new Error(`Bundle failed sandbox safety check: found forbidden ${check.name}`)
  }
}

await mkdir(dirname(outFile), { recursive: true })
await writeFile(outFile, finalSource, 'utf8')
console.log(`Built ${outFile} (${Buffer.byteLength(finalSource, 'utf8')} bytes)`)
