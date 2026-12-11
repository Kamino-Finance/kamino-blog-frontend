// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getAllPosts } from '../content/source'
import { articleLinkTracking, describeClick, trackClicks, usePageViews, useReadMilestones } from './blogEvents'
import { capture } from './posthog'

vi.mock('./posthog', async (importOriginal) => ({ ...(await importOriginal<typeof import('./posthog')>()), capture: vi.fn() }))

const post = getAllPosts()[0]

afterEach(() => {
  vi.unstubAllEnvs()
  vi.mocked(capture).mockClear()
  document.body.innerHTML = ''
})

describe('usePageViews', () => {
  it('captures one pageview per pathname, ignoring query, hash and same-path navigations', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    function Shell() {
      usePageViews()
      return createElement(Outlet)
    }
    const router = createMemoryRouter(
      [
        {
          element: createElement(Shell),
          children: [
            { path: '/', element: null },
            { path: '/:slug', element: null },
          ],
        },
      ],
      { initialEntries: ['/'] },
    )
    const root = createRoot(document.createElement('div'))
    await act(async () => root.render(createElement(RouterProvider, { router })))
    for (const to of ['/?q=1', '/#top', '/', `/${post.slug}`, `/${post.slug}#intro`, '/']) {
      await act(() => router.navigate(to))
    }
    expect(vi.mocked(capture).mock.calls).toEqual([
      ['$pageview', { page_type: 'home' }],
      ['$pageview', { page_type: 'post', post_slug: post.slug, post_category: post.category }],
      ['$pageview', { page_type: 'home' }],
    ])
    act(() => root.unmount())
  })
})

describe('describeClick', () => {
  it('describes the nearest tracked element with its own and inherited parameters', () => {
    document.body.innerHTML = `
      <section data-track-source="related" data-track-post-slug="outer">
        <a data-track="post_click" data-track-post-slug="inner"><span id="target">Read</span></a>
        <p id="untracked">Text</p>
      </section>`
    expect(describeClick(document.getElementById('target'))).toEqual([
      'blog:post_click',
      { post_slug: 'inner', source: 'related' },
    ])
    expect(describeClick(document.getElementById('untracked'))).toBeUndefined()
    expect(describeClick(null)).toBeUndefined()
  })
})

describe('trackClicks', () => {
  it('sends one event per primary click or middle-clicked link and ignores right-clicks', () => {
    document.body.innerHTML = `
      <a href="https://kamino.com" data-track="outbound_click" data-track-destination="app"><span id="link">App</span></a>
      <button data-track="search_open" data-track-trigger="button"><span id="button">Search</span></button>`
    trackClicks()
    for (const id of ['link', 'button']) {
      const target = document.getElementById(id)!
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }))
      target.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, button: 1 }))
      target.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, button: 2 }))
    }
    expect(vi.mocked(capture).mock.calls).toEqual([
      ['blog:outbound_click', { destination: 'app' }],
      ['blog:outbound_click', { destination: 'app' }],
      ['blog:search_open', { trigger: 'button' }],
    ])
  })
})

describe('useReadMilestones', () => {
  it('reports each milestone once per article view, only after the scroll reset or the reader scrolling, and on the article URL', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    const article = document.createElement('article')
    let scrollY = 0
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 400 })
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => scrollY })
    article.getBoundingClientRect = () => ({ top: -scrollY, height: 2000 }) as DOMRect
    const scrollTo = async (y: number) => {
      scrollY = y
      await act(async () => {
        window.dispatchEvent(new Event('scroll'))
        await new Promise((resolve) => requestAnimationFrame(resolve))
      })
    }
    function Reader({ slug }: { slug: string }) {
      useReadMilestones({ current: article }, slug)
      return null
    }
    const root = createRoot(document.createElement('div'))
    window.history.replaceState(null, '', '/blog/a')
    await act(async () => root.render(createElement(Reader, { slug: 'a' })))
    for (const y of [300, 200, 700]) await scrollTo(y)
    window.history.replaceState(null, '', '/blog/category/announcements')
    await scrollTo(1600)

    window.history.replaceState(null, '', '/blog/b/')
    await act(async () => root.render(createElement(Reader, { slug: 'b' })))
    for (const y of [1600, 900, 0, 1600]) await scrollTo(y)

    window.history.replaceState(null, '', '/blog/c')
    await act(async () => root.render(createElement(Reader, { slug: 'c' })))
    await scrollTo(1200)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }))
    await scrollTo(1300)
    window.dispatchEvent(new Event('wheel'))
    await scrollTo(1300)
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 700 })
    await act(async () => {
      window.dispatchEvent(new Event('resize'))
      await new Promise((resolve) => requestAnimationFrame(resolve))
    })
    expect(vi.mocked(capture).mock.calls).toEqual([
      ['blog:article_progress', { post_slug: 'a', depth: 25 }],
      ['blog:article_progress', { post_slug: 'a', depth: 50 }],
      ['blog:article_progress', { post_slug: 'b', depth: 25 }],
      ['blog:article_progress', { post_slug: 'b', depth: 50 }],
      ['blog:article_progress', { post_slug: 'b', depth: 75 }],
      ['blog:article_progress', { post_slug: 'b', depth: 100 }],
      ['blog:article_progress', { post_slug: 'c', depth: 25 }],
      ['blog:article_progress', { post_slug: 'c', depth: 50 }],
      ['blog:article_progress', { post_slug: 'c', depth: 75 }],
      ['blog:article_progress', { post_slug: 'c', depth: 100 }],
    ])
    act(() => root.unmount())
  })
})

describe('articleLinkTracking', () => {
  const link = { 'data-track': 'article_link_click' }

  it('sends blog pages, known Kamino sections and other domains, never query, fragment, email or other URL text', () => {
    vi.stubEnv('BASE_URL', '/blog/')
    window.history.replaceState(null, '', '/blog/category/announcements')
    const blog = (path: string) => ({ ...link, 'data-track-link-domain': 'blog', 'data-track-link-path': path })
    expect(articleLinkTracking('/category/announcements?x=1#top')).toEqual(blog('/category/announcements'))
    expect(articleLinkTracking('https://kamino.com/blog/posts?x=1')).toEqual(blog('/posts'))
    expect(articleLinkTracking('https://kamino.com/blog')).toEqual(blog('/'))
    expect(articleLinkTracking('/invite/alice%40example.com')).toEqual(blog('not-found'))
    expect(articleLinkTracking('https://kamino.com/borrow/jupsol-market?ref=blog')).toEqual({ ...link, 'data-track-link-domain': 'kamino.com', 'data-track-link-section': 'borrow' })
    expect(articleLinkTracking('https://www.kamino.com')).toEqual({ ...link, 'data-track-link-domain': 'www.kamino.com', 'data-track-link-section': '' })
    expect(articleLinkTracking('https://kamino.com/alice%40example.com')).toEqual({ ...link, 'data-track-link-domain': 'kamino.com' })
    expect(articleLinkTracking('//partner.example/invite/alice%40example.com')).toEqual({ ...link, 'data-track-link-domain': 'partner.example' })
    expect(articleLinkTracking('https://a.b.partner.example./x')).toEqual({ ...link, 'data-track-link-domain': 'partner.example' })
    for (const href of ['https://partner.co.uk/x', 'https://alice.edu.fr/x']) expect(articleLinkTracking(href)).toEqual(link)
    expect(articleLinkTracking('https://alice-smith.kamino.com/borrow')).toEqual({ ...link, 'data-track-link-domain': 'kamino.com', 'data-track-link-section': 'borrow' })
    expect(articleLinkTracking('https://manage.kamino.com')).toEqual({ ...link, 'data-track-link-domain': 'manage.kamino.com', 'data-track-link-section': '' })
    expect(articleLinkTracking('http://intranet/x')).toEqual(link)
    for (const href of ['../posts', '.', '#intro']) expect(articleLinkTracking(href)).toEqual({ ...link, 'data-track-link-domain': 'blog' })
    expect(articleLinkTracking('https://partner.example/invite/alice%40example.com')).toEqual({ ...link, 'data-track-link-domain': 'partner.example' })
    expect(articleLinkTracking('https://alice-smith.customer.example:8443/x')).toEqual({ ...link, 'data-track-link-domain': 'customer.example' })
    expect(articleLinkTracking('http://203.0.113.7/x')).toEqual(link)
    expect(articleLinkTracking('https://app.kamino.com/blog/posts')).toEqual({ ...link, 'data-track-link-domain': 'app.kamino.com' })
    expect(articleLinkTracking('https://kamino.com.evil.example/borrow')).toEqual({ ...link, 'data-track-link-domain': 'evil.example' })
    for (const href of ['mailto:someone@kamino.com', 'MAILTO:someone@kamino.com']) {
      expect(articleLinkTracking(href)).toEqual({ ...link, 'data-track-link-domain': 'email' })
    }
    expect(articleLinkTracking('mailto:')).toEqual({ ...link, 'data-track-link-domain': 'email' })
  })
})
