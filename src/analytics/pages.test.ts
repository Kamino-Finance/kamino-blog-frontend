import { describe, expect, it } from 'vitest'
import { AUTHORS, getAllPosts } from '../content/source'
import { describeRoute } from './pages'

describe('describeRoute', () => {
  it('names each page and reports anything the routes would not render as not found', () => {
    const post = getAllPosts()[0]
    expect(describeRoute('/')).toEqual({ page_type: 'home' })
    expect(describeRoute('')).toEqual({ page_type: 'home' })
    expect(describeRoute('/posts')).toEqual({ page_type: 'archive' })
    expect(describeRoute('/POSTS')).toEqual({ page_type: 'archive' })
    expect(describeRoute('/posts//')).toEqual({ page_type: 'archive' })
    expect(describeRoute('/category/%61nnouncements')).toEqual({ page_type: 'category', category: 'announcements' })
    expect(describeRoute(`/${post.slug}/`)).toEqual({ page_type: 'post', post_slug: post.slug, post_category: post.category })
    expect(describeRoute('/category/announcements')).toEqual({ page_type: 'category', category: 'announcements' })
    expect(describeRoute(`/authors/${AUTHORS[0].slug}`)).toEqual({ page_type: 'author', author_slug: AUTHORS[0].slug })
    for (const path of ['/no-such-post', '/category/nope', '/authors/nope', '/category', '/posts/2', '/a/b/c', '/%E0%A4%A', '/CATEGORY//%61nnouncements']) {
      expect(describeRoute(path)).toEqual({ page_type: 'not_found' })
    }
  })
})
