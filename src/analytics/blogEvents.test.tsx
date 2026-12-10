// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getAllPosts } from '../content/source'
import { describeClick, trackClicks, usePageViews } from './blogEvents'
import { capture } from './posthog'

vi.mock('./posthog', () => ({ capture: vi.fn() }))

const post = getAllPosts()[0]

afterEach(() => {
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
