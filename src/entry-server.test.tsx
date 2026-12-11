import { describe, expect, it } from 'vitest'
import { AUTHORS, CATEGORIES, getAllPosts } from './content/source'
import { prerenderPaths, render } from './entry-server'

describe('prerendering', () => {
  it('lists every public route', () => {
    const { paths, skipped } = prerenderPaths()
    expect(skipped).toEqual([])
    expect(paths).toEqual(
      expect.arrayContaining([
        '/',
        '/posts',
        ...CATEGORIES.map((c) => `/category/${c.slug}`),
        ...AUTHORS.map((a) => `/authors/${a.slug}`),
        ...getAllPosts().map((p) => `/${p.slug}`),
      ]),
    )
  })

  it('renders each route without a browser, with its metadata in the head', async () => {
    expect(typeof window).toBe('undefined')
    for (const path of prerenderPaths().paths) {
      const { head, root } = await render(path)
      expect(root.startsWith(`<div id="root" data-prerendered-route="${path}">`)).toBe(true)
      expect(head).toContain(`<link rel="canonical" href="${import.meta.env.SITE_URL}${path === '/' ? '' : path}"/>`)
      expect(head).not.toContain('noindex')
    }
  })

  it("renders an article's text and description", async () => {
    const post = getAllPosts()[0]
    const { head, root } = await render(`/${post.slug}`)
    expect(root).toMatch(new RegExp(`<h1[^>]*>${escapeHtml(post.title)}</h1>`))
    expect(head).toContain(`<meta name="description" content="${escapeHtml(post.seo?.description ?? post.excerpt)}"/>`)
    expect(head).toContain('<meta property="og:type" content="article"/>')
  })
})

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;')
}
