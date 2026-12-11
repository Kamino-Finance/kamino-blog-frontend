import { MotionConfig } from 'framer-motion'
import type { RouteObject } from 'react-router-dom'
import { Layout } from './components/Layout'
import { Index } from './pages/Index'
import { Archive } from './pages/Archive'
import { Post } from './pages/Post'
import { Category } from './pages/Category'
import { Author } from './pages/Author'
import { NotFound } from './pages/NotFound'

// Base path the app is mounted under. Locally '/'; production builds set
// `BLOG_BASE=/blog/` (see vite.config.ts), from which the router basename
// derives automatically.
export const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || undefined

// The more specific `/category` and `/authors` routes are ranked ahead of the
// catch-all `/:slug` post route.
export const routes: RouteObject[] = [
  {
    element: (
      <MotionConfig reducedMotion="user">
        <Layout />
      </MotionConfig>
    ),
    children: [
      { path: '/', element: <Index /> },
      { path: '/posts', element: <Archive /> },
      { path: '/category/:slug', element: <Category /> },
      { path: '/authors/:slug', element: <Author /> },
      { path: '/:slug', element: <Post /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]
