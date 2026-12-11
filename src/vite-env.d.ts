/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** PostHog project key; analytics stays off unless it and the API host are set. */
  readonly VITE_POSTHOG_KEY?: string
  /** PostHog ingestion host or same-origin relay path, e.g. `/relay`. */
  readonly VITE_POSTHOG_API_HOST?: string
  /** Canonical blog URL without a trailing slash, from `SITE_URL` (see vite.config.ts). */
  readonly SITE_URL: string
}
