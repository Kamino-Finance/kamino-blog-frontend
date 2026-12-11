import type { Properties } from 'posthog-js'
import { CATEGORIES } from '../content/categories'
import { getAuthor, getPost } from '../content/source'

const CATEGORY_SLUGS = new Set<string>(CATEGORIES.map((c) => c.slug))
const NOT_FOUND = { page_type: 'not_found' }

export function describeRoute(routerPath: string): Properties {
  const segments = decodedSegments(routerPath)
  if (!segments) return NOT_FOUND
  const [first, second, ...rest] = segments
  if (!first) return { page_type: 'home' }
  if (rest.length > 0) return NOT_FOUND
  const section = first.toLowerCase()
  if (second === undefined) {
    if (section === 'posts') return { page_type: 'archive' }
    const post = getPost(first)
    return post ? { page_type: 'post', post_slug: post.slug, post_category: post.category } : NOT_FOUND
  }
  if (section === 'category' && CATEGORY_SLUGS.has(second)) return { page_type: 'category', category: second }
  if (section === 'authors' && getAuthor(second)) return { page_type: 'author', author_slug: second }
  return NOT_FOUND
}

function decodedSegments(routerPath: string): string[] | undefined {
  const segments = routerPath.replace(/^\//, '').replace(/\/+$/, '').split('/')
  if (segments.length > 1 && segments.includes('')) return undefined
  try {
    return segments.filter(Boolean).map(decodeURIComponent)
  } catch {
    return undefined
  }
}
