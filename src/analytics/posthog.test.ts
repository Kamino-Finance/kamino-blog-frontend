import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaptureResult } from 'posthog-js'
import { getAllPosts } from '../content/source'

const init = vi.fn()
const sdkCapture = vi.fn()
const requestIdleCallback = vi.fn((run: () => void) => run())
vi.mock('posthog-js/no-external', () => ({ default: { init } }))

const CONFIG = { key: 'phc_test', apiHost: 'https://ingest.test' }

function stubBrowser({ webdriver = false, search = '', pathname = '/blog/', storage = true } = {}) {
  vi.stubGlobal('navigator', { webdriver })
  vi.stubGlobal('window', {
    location: { origin: 'https://kamino.com', host: 'kamino.com', pathname, search },
    requestIdleCallback,
    localStorage: {
      setItem: () => {
        if (!storage) throw new DOMException('blocked', 'SecurityError')
      },
      removeItem: () => {},
    },
  })
}

async function loadModule() {
  vi.resetModules()
  vi.stubEnv('BASE_URL', '/blog/')
  return import('./posthog')
}

beforeEach(() => {
  init.mockReset().mockReturnValue({ capture: sdkCapture })
  sdkCapture.mockReset()
  requestIdleCallback.mockClear()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('readAnalyticsConfig', () => {
  it('needs both the key and the API host', async () => {
    const { readAnalyticsConfig } = await loadModule()
    expect(readAnalyticsConfig({})).toBeUndefined()
    expect(readAnalyticsConfig({ VITE_POSTHOG_KEY: 'phc_test' })).toBeUndefined()
    expect(readAnalyticsConfig({ VITE_POSTHOG_API_HOST: '/relay' })).toBeUndefined()
    expect(readAnalyticsConfig({ VITE_POSTHOG_KEY: ' phc_test ', VITE_POSTHOG_API_HOST: ' /relay ' })).toEqual({
      key: 'phc_test',
      apiHost: '/relay',
    })
  })
})

describe('startAnalytics', () => {
  it('never schedules the SDK without configuration and drops captures', async () => {
    stubBrowser()
    const { startAnalytics, capture } = await loadModule()
    vi.stubEnv('VITE_POSTHOG_KEY', '')
    vi.stubEnv('VITE_POSTHOG_API_HOST', '')
    startAnalytics(undefined)
    capture('ignored')
    expect(requestIdleCallback).not.toHaveBeenCalled()
  })

  it('skips automated browsers unless PostHog debugging is requested', async () => {
    stubBrowser({ webdriver: true })
    const skipped = await loadModule()
    skipped.startAnalytics(CONFIG)
    expect(requestIdleCallback).not.toHaveBeenCalled()

    stubBrowser({ webdriver: true, search: '?__posthog_debug=true' })
    const debugged = await loadModule()
    debugged.startAnalytics(CONFIG)
    await vi.waitFor(() => expect(init).toHaveBeenCalledOnce())
    expect(init.mock.calls[0][1]).toMatchObject({ opt_out_useragent_filter: true })
  })

  it('initialises once in its own storage without automatic capture', async () => {
    stubBrowser()
    const { startAnalytics } = await loadModule()
    startAnalytics(CONFIG)
    startAnalytics(CONFIG)
    await vi.waitFor(() => expect(init).toHaveBeenCalledOnce())
    expect(requestIdleCallback).toHaveBeenCalledOnce()
    expect(init.mock.calls[0]).toEqual([
      'phc_test',
      expect.objectContaining({
        api_host: 'https://ingest.test',
        persistence: 'localStorage',
        persistence_name: 'kamino_blog',
        person_profiles: 'identified_only',
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        disable_session_recording: true,
        advanced_disable_flags: true,
        save_campaign_params: false,
      }),
    ])
  })

  it('keeps PostHog in memory when localStorage is unavailable, never falling back to cookies', async () => {
    stubBrowser({ storage: false })
    const { startAnalytics } = await loadModule()
    startAnalytics(CONFIG)
    await vi.waitFor(() => expect(init).toHaveBeenCalledOnce())
    expect(init.mock.calls[0][1]).toMatchObject({ persistence: 'memory' })
  })

  it('flushes events queued before load with the page they happened on', async () => {
    let load = () => {}
    requestIdleCallback.mockImplementationOnce((run) => {
      load = run
    })
    stubBrowser({ pathname: '/blog/first-post' })
    const { startAnalytics, capture } = await loadModule()
    capture('before start')
    startAnalytics(CONFIG)
    capture('queued', { page_type: 'post' })
    load()
    await vi.waitFor(() => expect(sdkCapture).toHaveBeenCalledOnce())
    expect(sdkCapture).toHaveBeenCalledWith(
      'queued',
      { $current_url: 'https://kamino.com/blog/first-post', $pathname: '/blog/first-post', page_type: 'post' },
      { timestamp: expect.any(Date) },
    )
    capture('after load')
    expect(sdkCapture).toHaveBeenLastCalledWith('after load', undefined)
  })
})

describe('redactEvent', () => {
  const post = getAllPosts()[0]

  it('removes query strings, fragments, query-derived and person properties', async () => {
    stubBrowser()
    const { redactEvent } = await loadModule()
    const event = {
      event: '$pageview',
      properties: {
        $current_url: `https://kamino.com/blog/${post.slug}?email=a@b.co#intro`,
        $referrer: 'https://www.google.com/search?q=a@b.co',
        $pathname: `/blog/${post.slug}`,
        $search_engine: 'google',
        ph_keyword: 'a@b.co',
        $session_entry_url: 'https://kamino.com/blog?utm_term=a@b.co',
        $session_entry_utm_term: 'a@b.co',
        $session_entry_gclid: 'click-id',
        page_type: 'post',
      },
      $set: { $current_url: 'https://kamino.com/blog' },
      $set_once: { utm_term: 'a@b.co' },
    } as unknown as CaptureResult
    expect(redactEvent(event)).toEqual({
      event: '$pageview',
      properties: {
        $current_url: `https://kamino.com/blog/${post.slug}`,
        $referrer: 'https://www.google.com',
        $pathname: `/blog/${post.slug}`,
        $search_engine: 'google',
        $session_entry_url: 'https://kamino.com/blog',
        page_type: 'post',
      },
    })
    expect(redactEvent(null)).toBeNull()
    expect(redactEvent({ event: '$set', properties: {}, $set_once: { utm_term: 'a@b.co' } } as unknown as CaptureResult)).toBeNull()
  })

  it('sends only real blog paths and the origin of other URLs', async () => {
    stubBrowser()
    const { redactEvent } = await loadModule()
    const event = {
      event: '$pageview',
      properties: {
        $current_url: 'https://kamino.com/blog/alice@example.com',
        $pathname: '/blog/alice@example.com',
        $prev_pageview_pathname: '/blog/category/announcements',
        $session_entry_pathname: '/blog',
        $referrer: 'https://kamino.com/portfolio/wallet-address',
        $session_entry_referrer: 'https://mail.example/u/0/inbox',
      },
    } as unknown as CaptureResult
    expect(redactEvent(event)?.properties).toEqual({
      $current_url: 'https://kamino.com/blog/not-found',
      $pathname: '/blog/not-found',
      $prev_pageview_pathname: '/blog/category/announcements',
      $session_entry_pathname: '/blog',
      $referrer: 'https://kamino.com',
      $session_entry_referrer: 'https://mail.example',
    })
  })
})
