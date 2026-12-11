import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import './index.css'
import { basename, routes } from './routes'
import { isPrerenderedFor } from './prerendered'
import { startAnalytics } from './analytics/posthog'
import { trackClicks } from './analytics/blogEvents'

// A data router (createBrowserRouter) — required for View Transitions
// (`<Link viewTransition>` + `useViewTransitionState`) that power the
// shared-element cover→hero morph.
const router = createBrowserRouter(routes, { basename })

startAnalytics()
trackClicks()

const root = document.getElementById('root')!
const app = (
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
)
if (isPrerenderedFor(root, router.state.location.pathname)) hydrateRoot(root, app)
else createRoot(root).render(app)
