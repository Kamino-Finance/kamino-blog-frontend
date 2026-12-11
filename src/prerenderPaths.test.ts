import { describe, expect, it, vi } from 'vitest'
import { prerenderPaths, render } from './entry-server'

vi.mock('./content/source', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./content/source')>()),
  AUTHORS: [],
  getAllPosts: () => ['plain-post', 'café', 'news/update', 'v2.0', '50%-off'].map((slug) => ({ slug })),
}))

describe('prerenderPaths', () => {
  it('skips slugs that hosting cannot map to a page', () => {
    const { paths, skipped } = prerenderPaths()
    expect(paths).toEqual(expect.arrayContaining(['/', '/posts', '/category/announcements', '/plain-post', '/café']))
    expect(skipped).toEqual(['/news/update', '/v2.0', '/50%-off'])
  })

  it('marks a page with the URL path the browser reports', async () => {
    expect((await render('/café')).root).toContain('data-prerendered-route="/caf%C3%A9"')
  })
})
