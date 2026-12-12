/**
 * The official instance. Only used to recognise stoat.chat's own hostnames
 * (normalizeHost) — never as a default for a build (e7).
 */
export const STOAT_HOST = "stoat.chat";
const STOAT_API = "https://api.stoat.chat";

/** Where this build was loaded from: the default instance for e7. */
const page = typeof location !== "undefined" ? location : undefined;
const pageHost = () => page?.host;
const pageApi = () => (page ? `${page.origin}/api` : undefined);

/** App `stoat.json` endpoint format */
export interface AppConfig {
  api: string;
}

/**
 * Fetch env var by name, optionally only when in dev mode.
 * Also prevents compiler from optimizing out injected strings in Docker
 */
const getEnv = (name: string, devOnly?: boolean) =>
  !devOnly || import.meta.env.DEV
    ? (import.meta.env[name] as string)
    : undefined;

/** If host is Stoat, normalize to STOAT_HOST, else return host */
export const normalizeHost = (host: string) =>
  [
    // historically...
    "api.revolt.chat",
    "beta.revolt.chat",
    "revolt.chat",
    // ... and now:
    "api.stoat.chat",
    "beta.stoat.chat",
  ].includes(host)
    ? STOAT_HOST
    : host;

const isStoatOfficialAPI = (api: string) =>
  [
    "https://api.revolt.chat",
    "https://api.stoat.chat",
    "https://stoat.chat/api",
    "https://beta.stoat.chat/api",
    "canary-api.stoat.chat",
  ].includes(api);

// e7: fall back to the page's own origin, not to stoat.chat
const DEFAULT_HOST = normalizeHost(
  getEnv("VITE_DEV_HOST", true) ||
    getEnv("VITE_HOST") ||
    pageHost() ||
    STOAT_HOST,
);

const DEFAULT_API_URL =
  getEnv("VITE_DEV_API_URL", true) ||
  getEnv("VITE_API_URL") ||
  pageApi() ||
  STOAT_API;

if (!isStoatOfficialAPI(DEFAULT_API_URL) && DEFAULT_HOST === STOAT_HOST)
  console.error("VITE_HOST required when VITE_API_URL is set!");

export default {
  /** Default instance (without the protocol) */
  DEFAULT_HOST,
  /** API URL of default instance */
  DEFAULT_API_URL,
  /** WS server override for development */
  DEV_WS_URL: getEnv("VITE_DEV_WS_URL"),
  /** Media server override for development */
  DEV_MEDIA_URL: getEnv("VITE_DEV_MEDIA_URL"),
  /** Proxy server override for development */
  DEV_PROXY_URL: getEnv("VITE_DEV_PROXY_URL"),
  /** Gifbox server origin override for development */
  DEV_GIFBOX_URL: getEnv("VITE_DEV_GIFBOX_URL"),
  /**
   * Gifbox API key for self-hosted instances
   */
  GIFBOX_API_KEY: getEnv("VITE_GIFBOX_API_KEY"),
  /**
   * RNNoise worklet CDN host location. Defaults to blank, which uses the url provided by the livekit-rnnoise-processor package.
   */
  RNNOISE_WORKLET_CDN_URL: getEnv("VITE_RNNOISE_WORKLET_CDN_URL"),
  /**
   * e7: runtime-injected optional overrides (via docker/inject.js). Must go through getEnv()
   * so Vite / esbuild cannot constant-fold away fallbacks against the "__VITE_*__" placeholders.
   */
  EMOJI_CDN: getEnv("VITE_EMOJI_CDN"),
  GEO_URL: getEnv("VITE_GEO_URL"),
  GIFBOX_SITE_URL: getEnv("VITE_GIFBOX_SITE_URL"),
  /**
   * Session ID to set during development.
   */
  DEVELOPMENT_SESSION_ID: getEnv("VITE_SESSION_ID", true),
  /**
   * Token to set during development.
   */
  DEVELOPMENT_TOKEN: getEnv("VITE_TOKEN", true),
  /**
   * User ID to set during development.
   */
  DEVELOPMENT_USER_ID: getEnv("VITE_USER_ID", true),
};
