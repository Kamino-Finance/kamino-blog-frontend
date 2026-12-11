# Kamino Blog

A standalone, production-ready blog frontend for **kamino.com/blog** —
announcements, partner stories, and product deep dives — built to the Kamino
design language with rich page transitions. It comes with a fully wired
**Sanity** CMS so marketing publishes without developer involvement.

This repository is the entire deliverable: the website (`src/`) **and** the
Sanity Studio marketing uses (`studio/`). It builds and runs on its own — no
monorepo, no `@kamino/*` packages, no workspace setup.

---

## What you're shipping (read this first)

The blog already works end to end: it pulls **published** content from Sanity at
build time, renders it, and marketing edits it in the Studio. Clone it, run it,
and you'll see the real content immediately.

To take it live at **kamino.com/blog**, the dev team does five things. Each is
detailed step-by-step in **[`HANDOFF.md`](HANDOFF.md)** — that file is the go-live
runbook; this README explains how the pieces fit.

1. **Get Sanity access + a read token.** Join the Sanity project (`2kksiz70`) and
   set `SANITY_READ_TOKEN` in your build environment. *(HANDOFF Step 1)*
2. **Deploy it through GitHub Actions.** The production workflow builds with
   `BLOG_BASE=/blog/` and uploads to the dedicated AWS bucket. *(HANDOFF Step 3)*
3. **Deploy the Sanity publish function.** Every published content change
   triggers the production workflow through the repository-scoped GitHub App.
   *(HANDOFF Step 5)*
4. **Wire the newsletter** form to your email provider — it's a stub today.
   *(see [Newsletter](#newsletter))*
5. **Deploy the Studio** under your own host, or keep the existing one.
   *(HANDOFF Step 6)*

The application remains independent from the main webapp. Its build and
deployment lifecycle is owned by this repository.

---

## Quick start

```bash
npm ci
npm run dev        # http://localhost:5250
npm run build      # sync from Sanity → generate feeds → typecheck → build and prerender to dist/
npm run check      # typecheck + lint
```

Use Node 20.19+, 22.13+, or 24+. With no `SANITY_READ_TOKEN` set, local `dev` and
`build` fall back to the committed seed content. Copy `.env.example` to
`.env.local` to configure it locally (both are gitignored).

---

## How content works

Every surface reads content through **one module** — `src/content/source.ts`
(`getAllPosts`, `getPost`, `getPostsByCategory`, `getRelatedPosts`, `searchPosts`,
…). Nothing in the UI touches storage directly.

That module reads `src/content/generated/content.json`, which is produced from
Sanity at build time:

```
Sanity (Studio)  ──prebuild sync──▶  content.json  ──▶  source.ts  ──▶  UI
```

- **`scripts/sync-content.ts`** (runs in `prebuild`, or `npm run sync`) fetches
  published posts + authors from Sanity and maps them through
  **`sanity/adapter.ts`** (Sanity portable-text → the app's block model).
- Local builds fall back to seed content when Sanity is unavailable. Production
  sets `SANITY_SYNC_REQUIRED=true`, which fails the deployment instead of
  publishing seed content.
- Body content is a CMS-agnostic **block model** (`src/content/types.ts`) rendered
  by one `<PostBody>`: paragraph, headings, lists, image, gallery, quote, callout,
  code, table, stat, embed, divider.

---

## The Sanity CMS

Project `2kksiz70`, dataset `production`.

- **Studio** (`studio/`) — currently deployed at
  **https://kamino-blog.sanity.studio**. Marketing authors and publishes here.
  `cd studio && npm run deploy` updates it.
- **Schema** — `studio/schemaTypes/` is the source of truth for content shape. If
  you change it, update `sanity/adapter.ts` to match.
- **Read token** — build-only, in `SANITY_READ_TOKEN`; never shipped to the
  browser. Create a **Viewer** token at manage.sanity.io → project `2kksiz70` →
  API → Tokens.
- **Seeding** — `npm run seed:sanity` regenerates `seed.ndjson`; import with
  `cd studio && npm run import`.

**Auto-rebuild on publish.** Because content is baked in at build time, a publish
takes effect on the next rebuild. The `deploy-blog` Sanity Function authenticates
as a repository-scoped GitHub App and calls the GitHub Actions
`workflow_dispatch` endpoint after published posts or authors change. Draft edits
do not invoke it. Full setup instructions are in [`HANDOFF.md`](HANDOFF.md)
(Step 5).

---

## Deploying at kamino.com/blog

The app is subpath-ready. Build with the base path and canonical URL set:

```bash
BLOG_BASE=/blog/ SITE_URL=https://kamino.com/blog npm run build
```

`vite.config.ts` reads `BLOG_BASE` (asset paths); `src/routes.tsx` derives the
router `basename` from it automatically. `public/sitemap.xml`,
`public/feed.xml` and each page's canonical URL come from `SITE_URL`.

Production deploys are defined in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).
The workflow builds on pushes to `master` or manual dispatches, assumes the AWS
deployment role through GitHub OIDC, uploads `dist/` to the private blog bucket
under `blog/` and, until the kamino.com stack update ships, at the bucket root,
and invalidates the blog's viewer and rewritten mutable paths. CloudFront selects
the blog origin for `/blog` and `/blog/*`; its viewer-request function maps SPA
routes to `blog/index.html` and keeps the `/blog` prefix on files, so blog cache
entries never collide with the webapp's (see `scripts/cloudformation/README.md`
in `kamino-webapp`). The prerendered pages are uploaded under `blog/pages/`; the
function change that serves them is in [`HANDOFF.md`](HANDOFF.md) (Step 3 →
Serving the prerendered pages).

---

## Environment variables

| Variable | When | Purpose |
| --- | --- | --- |
| `SANITY_READ_TOKEN` | build | Pull published content from Sanity. Required by the production workflow. |
| `SANITY_SYNC_REQUIRED` | production build | Fail instead of deploying seed content when Sanity cannot be read. |
| `BLOG_BASE` | build | Subpath base, e.g. `/blog/`. Sets asset paths + router basename. Leave unset for local dev. |
| `SITE_URL` | build | Canonical URL for `sitemap.xml`, `feed.xml` and page metadata. |
| `SANITY_PROJECT_ID` | build (optional) | Overrides the default `2kksiz70`. |
| `VITE_POSTHOG_KEY` | build (optional) | Public PostHog project key. Analytics is off unless this and `VITE_POSTHOG_API_HOST` are set. |
| `VITE_POSTHOG_API_HOST` | build (optional) | PostHog ingestion host or same-origin relay path, e.g. kamino.com's `/relay`. |
| `GITHUB_APP_PRIVATE_KEY_BASE64` | Sanity Function | Base64-encoded private key for the repository-scoped GitHub App. Set with `sanity functions env add`, never as a Studio variable. |

---

## Project structure

```
src/
  content/        content model (types.ts), the data seam (source.ts),
                  generated/content.json, and local seed posts/
  components/     blog/ (PostBody + block renderers, cards, featured hero,
                  search, reading progress, TOC, lightbox…), illustrations/, ui/
  design/         vendored motion tiers + curated icons
  styles/vendor/  vendored design tokens (byte-identical to the Kamino DS)
  pages/          Index · Post · Category · Author · NotFound
sanity/           portable-text → block-model adapter (used at build time)
scripts/          sync-content.ts (Sanity → content.json), generate-feeds.ts
studio/           the Sanity Studio, Blueprint, and publish function
public/fonts/     vendored Aeonik / Aeonik Fono
```

Routes (`src/routes.tsx`): `/` index · `/:slug` post · `/category/:slug` ·
`/authors/:slug` · `*` 404. Uses a **data router** — required for the
View-Transitions shared-element cover→hero morph.

**Prerendering.** `npm run build` also builds `src/entry-server.tsx` for Node
and runs `scripts/prerender.ts`, which renders every route of
`prerenderPaths()` (home, `/posts`, categories, authors and posts) into
`dist/pages/<path>/index.html` with that page's `<Seo>` tags in `<head>`.
The browser hydrates a prerendered page and renders any other path from the
`dist/index.html` shell. Render code therefore runs in Node too: read
`window` and `document` in effects and event handlers, not while rendering.
A slug containing `.`, `%`, `?`, `#`, `/`, `\` or whitespace gets no page
and cannot be opened directly. Hosting is in [`HANDOFF.md`](HANDOFF.md) (Step 3).

---

## Analytics

`src/analytics/posthog.ts` owns the PostHog SDK. Production reports to the
kamino.com app's project through its same-origin `/relay` ingestion proxy; the
production workflow sets the two public `VITE_POSTHOG_*` values.

- **Off by default.** Local `dev`, `build` and `preview` load nothing unless both
  values are set. To test, point them at a test project or a local mock — never
  the production key.
- **Explicit events only.** No autocapture, automatic pageviews, session replay,
  surveys, feature flags or remote config. The SDK is bundled
  (`posthog-js/no-external`, pinned) and never loads remote scripts.
- **Privacy.** Anonymous visitors get no person profile; the blog never calls
  `identify` and keeps its own `localStorage` (`kamino_blog`; memory when unavailable, never a cookie), so
  the app's wallet identity never reaches blog events. URLs lose their query string and fragment;
  paths are sent only for real blog pages (anything else reports as
  `/blog/not-found`) and other sites' URLs only as their origin; campaign,
  click-ID, search-keyword and person properties are dropped; form values are
  never captured.
- **Automated browsers** are skipped; add `?__posthog_debug=true` to test with one.

### Events

PostHog adds its standard properties (`$pathname`, query-free `$current_url`,
device and session). `src/analytics/blogEvents.ts` sends:

| Event | When | Properties |
| --- | --- | --- |
| `$pageview` | Each new pathname (query, hash and same-path navigations are not new pages) | `page_type`: `home` \| `archive` \| `post` \| `category` \| `author` \| `not_found`; posts add `post_slug`, `post_category`; categories `category`; authors `author_slug` |
| `blog:post_click` | A post hero, card, row or search result | `post_slug`, `source`: `featured` \| `list` \| `highlights` \| `related` \| `search` |
| `blog:outbound_click` | Launch app, docs, about, contact, socials, RSS | `destination`, `placement`: `nav` \| `mobile_menu` \| `footer` |
| `blog:share_click` | A post's share buttons | `method`: `copy_link` \| `x` \| `linkedin`, `post_slug` |
| `blog:category_filter` | Choosing a different category on the index | `category`: `all` or a category slug |
| `blog:search_open` | Opening search | `trigger`: `button` \| `shortcut` |
| `blog:article_progress` | 25, 50, 75 and 100% of an article has been on screen (100 = its end), once each per article view | `post_slug`, `depth` |
| `blog:article_link_click` | A link in an article's text — CTA attribution for app, docs and partner links | `post_slug`, `link_domain` (`blog` for blog links, `email` for mailto); blog links (relative or on kamino.com/blog) add `link_path` (the router path of a real page, else `not-found`); other Kamino links report a known host (else `kamino.com`) and add `link_section` when it is a known product section (e.g. `borrow`, `earn`, `docs`); other sites send only their domain (last two labels; none when that is ambiguous, e.g. `co.uk`, or an IP address); page-relative blog links send no path |
| `$pageleave` | Leaving the site from a page | PostHog's `$prev_pageview_*` duration and scroll depth |

Each `$pageview` after the first also carries PostHog's `$prev_pageview_*`
duration and scroll depth of the page before it. Outbound clicks on a post are
attributed to it through `$pathname`.

Clicks are declarative: `data-track="<name>"` on the clicked element sends
`blog:<name>` once per click (middle-clicks included on links), with every `data-track-*` attribute on it and its
ancestors as snake_case properties (the nearest wins). Never put user input in a
`data-track-*` attribute.

## Illustrations

Covers and inline visuals are first-class slots; set them in Sanity. Cover art
renders **16:9** (1920×1080 works well) — the banner on cards, the featured hero,
and the post header. When an image is absent,
`src/components/illustrations/CoverArt.tsx` renders a category-tinted placeholder
so nothing is ever empty. Body images support `inline` / `wide` / `full` widths
plus captions; galleries get a lightbox; video embeds take a poster image.

---

## Newsletter

The subscribe form (`src/components/blog/NewsletterCta.tsx`) is wired end to end
with a **stubbed** `submitEmail`. Replace it with a POST to your email provider
(Loops, Customer.io, etc.); the idle / submitting / success / error states are
already built.

---

## Design tokens

`src/styles/vendor/` and `tailwind/` are byte-identical copies of the Kamino
design system, vendored for portability. See each folder's README for provenance
and how to re-sync after a design-system update.
