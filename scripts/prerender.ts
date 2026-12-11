import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type * as EntryServer from '../src/entry-server'

process.env.NODE_ENV ??= 'production'

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dist = resolve(appRoot, 'dist')
const pagesDir = resolve(dist, 'pages')
const { prerenderPaths, render }: typeof EntryServer = await import(pathToFileURL(resolve(appRoot, 'dist-ssr/entry-server.js')).href)

const DEFAULT_HEAD = /<!--head-->[\s\S]*?<!--\/head-->/
const EMPTY_ROOT = '<div id="root"></div>'

const template = readFileSync(resolve(dist, 'index.html'), 'utf8')
for (const marker of [DEFAULT_HEAD, EMPTY_ROOT]) {
  if (template.split(marker).length !== 2) throw new Error(`dist/index.html must contain ${marker} exactly once`)
}

const { paths, skipped } = prerenderPaths()
for (const path of paths) {
  const page = await render(path)
  const file = resolve(pagesDir, `.${path}`, 'index.html')
  if (!file.startsWith(`${pagesDir}/`)) throw new Error(`${path} escapes dist/pages`)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, template.replace(DEFAULT_HEAD, () => page.head).replace(EMPTY_ROOT, () => page.root))
}
for (const path of skipped) console.warn(`[prerender] ${path} cannot be served as a page; opening its URL directly will not reach the blog.`)
console.log(`Prerendered ${paths.length} pages → ${pagesDir}`)
