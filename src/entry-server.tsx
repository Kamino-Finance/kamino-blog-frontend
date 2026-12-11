import { renderToString } from 'react-dom/server'
import { createStaticHandler, createStaticRouter, StaticRouterProvider } from 'react-router-dom'
import { basename, routes } from './routes'
import { PRERENDERED_ROUTE_ATTRIBUTE, routeKey } from './prerendered'
import { AUTHORS, CATEGORIES, getAllPosts } from './content/source'

export type RenderedPage = { head: string; root: string }

// The kamino.com CloudFront function serves a URL whose last segment has a dot as a
// file, and S3 reads the decoded URL path as the key, so these characters cannot
// reach a page.
const ROUTABLE_SEGMENT = /^[^./\\?#%\s\p{Cc}]+$/u
const ROOT_START = '<div id="root"'

const handler = createStaticHandler(routes, { basename })

export function prerenderPaths(): { paths: string[]; skipped: string[] } {
  const segmentLists = [
    [],
    ['posts'],
    ...CATEGORIES.map((c) => ['category', c.slug]),
    ...AUTHORS.map((a) => ['authors', a.slug]),
    ...getAllPosts().map((p) => [p.slug]),
  ]
  const paths = new Set<string>()
  const skipped: string[] = []
  for (const segments of segmentLists) {
    const path = `/${segments.join('/')}`
    if (segments.every((s) => ROUTABLE_SEGMENT.test(s))) paths.add(path)
    else skipped.push(path)
  }
  return { paths: [...paths], skipped }
}

export async function render(path: string): Promise<RenderedPage> {
  const url = new URL(`${basename ?? ''}${path}`, 'http://prerender.invalid')
  const context = await handler.query(new Request(url))
  if (context instanceof Response) throw new Error(`${path} responded with a ${context.status} redirect`)
  if (context.errors) throw new Error(`${path} failed to render: ${JSON.stringify(context.errors)}`)
  const html = renderToString(
    <div id="root" {...{ [PRERENDERED_ROUTE_ATTRIBUTE]: routeKey(url.pathname) }}>
      <StaticRouterProvider router={createStaticRouter(handler.dataRoutes, context)} context={context} hydrate={false} />
    </div>,
  )
  // Without a rendered <head>, React emits hoisted <title>, <meta> and <link> tags first.
  const start = html.indexOf(ROOT_START)
  return { head: html.slice(0, start), root: html.slice(start) }
}
