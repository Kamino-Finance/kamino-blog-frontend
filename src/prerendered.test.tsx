// @vitest-environment happy-dom
import { act } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { createBrowserRouter, createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getAllPosts } from './content/source'
import { render } from './entry-server'
import { isPrerenderedFor } from './prerendered'
import { routes } from './routes'
import { capture } from './analytics/posthog'

vi.mock('./analytics/posthog', async (importOriginal) => ({ ...(await importOriginal<typeof import('./analytics/posthog')>()), capture: vi.fn() }))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  document.body.innerHTML = ''
})

describe('prerendered pages', () => {
  it('match only the route they were rendered for', () => {
    const root = document.createElement('div')
    expect(isPrerenderedFor(root, '/')).toBe(false)
    root.setAttribute('data-prerendered-route', '/a')
    expect(isPrerenderedFor(root, '/a')).toBe(true)
    expect(isPrerenderedFor(root, '/a/')).toBe(true)
    expect(isPrerenderedFor(root, '/b')).toBe(false)
  })

  it('are recognised by the browser router under the production base path', async () => {
    vi.stubEnv('BASE_URL', '/blog/')
    vi.resetModules()
    const server = await import('./entry-server')
    const client = await import('./routes')
    for (const [path, url] of [['/', '/blog/'], [`/${getAllPosts()[0].slug}`, `/blog/${getAllPosts()[0].slug}/`]]) {
      document.body.innerHTML = (await server.render(path)).root
      window.history.replaceState(null, '', url)
      const router = createBrowserRouter(client.routes, { basename: client.basename })
      expect(isPrerenderedFor(document.getElementById('root')!, router.state.location.pathname)).toBe(true)
      router.dispose()
    }
  })

  it('hydrate a post without mismatches and report one pageview', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    const path = `/${getAllPosts()[0].slug}`
    document.body.innerHTML = (await render(path)).root
    const container = document.getElementById('root')!
    const errors: unknown[] = []
    vi.spyOn(console, 'error').mockImplementation((...args) => errors.push(args))
    const router = createMemoryRouter(routes, { initialEntries: [path] })
    await act(async () => {
      hydrateRoot(container, <RouterProvider router={router} />, { onRecoverableError: (error) => errors.push(error) })
    })
    expect(errors).toEqual([])
    expect(vi.mocked(capture).mock.calls.filter(([event]) => event === '$pageview')).toEqual([['$pageview', expect.objectContaining({ page_type: 'post' })]])
  })
})
