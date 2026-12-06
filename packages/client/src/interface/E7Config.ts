/**
 * e7: instance brand + configurable links (GET /e7/config, public).
 *
 * Loaded once per instance into a module-level signal, so every reader (home
 * page, settings sidebar, feedback page) sees the same reactive value. Until the
 * answer arrives — and whenever the backend is older than the route or offline —
 * the defaults are served, so nothing ever waits on it.
 *
 * The brand has two names: the platform (`brand.name`, "E7 Play") shown on /app,
 * and the operator (`brand.operator`, "Dynamic") that receives donations and
 * feedback. Both are managed by the instance admin (@systembot: /links set …).
 */
import { createSignal } from "solid-js";

import { useClient } from "@revolt/client";
import { useInstance } from "@revolt/instance";

export type E7LinkKey =
  | "donate"
  | "feedback"
  | "feedback_features"
  | "source"
  | "powered_by"
  // legal / support pages and the desktop download (login page, sign-up,
  // create dialogs, settings); every one of them hidden while unset
  | "terms"
  | "privacy"
  | "support"
  | "legal"
  | "download";

export type E7Links = Partial<Record<E7LinkKey, string>>;

export type E7Config = {
  brand: { name: string; operator: string };
  links: E7Links;
};

/** Served until /e7/config answers, and by backends that do not have the route. */
export const E7_DEFAULTS: Readonly<E7Config> = Object.freeze({
  brand: Object.freeze({ name: "E7 Play", operator: "Dynamic" }),
  links: Object.freeze({}) as E7Links,
});

/** Upstream project: always credited in the settings sidebar (AGPL). */
export const STOAT_SOURCE = "https://github.com/stoatchat";

const LINK_KEYS: E7LinkKey[] = [
  "donate",
  "feedback",
  "feedback_features",
  "source",
  "powered_by",
  "terms",
  "privacy",
  "support",
  "legal",
  "download",
];

const defaults = (): E7Config => ({
  brand: { ...E7_DEFAULTS.brand },
  links: {},
});

const [config, setConfig] = createSignal<E7Config>(defaults());

type Http = { get: (path: string) => Promise<unknown> };

let inflight: Promise<E7Config> | undefined;
let loadedFor: string | undefined;

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

/** Only absolute http(s) URLs ever reach an href (defence in depth for the DB). */
const isHttpUrl = (value: string) => /^https?:\/\/[^\s@]+$/i.test(value);

/** Fill in the defaults and keep only the known, well-formed entries. */
function normalise(raw: unknown): E7Config {
  const out = defaults();
  if (!raw || typeof raw !== "object") return out;
  const brand =
    (raw as { brand?: { name?: unknown; operator?: unknown } }).brand ?? {};
  out.brand.name = text(brand.name) ?? out.brand.name;
  out.brand.operator = text(brand.operator) ?? out.brand.operator;
  const links = (raw as { links?: Record<string, unknown> }).links ?? {};
  for (const key of LINK_KEYS) {
    const value = text(links[key]);
    if (value && isHttpUrl(value)) out.links[key] = value;
  }
  return out;
}

/** Current instance config (reactive; defaults until loaded). */
export const e7Config = config;

/**
 * Fetch /e7/config once per API host. Safe to call from anywhere, any number of
 * times: concurrent callers share one request, a failed one is retried on the
 * next call (a backend without the route just keeps the defaults).
 */
export function ensureE7Config(api: Http): Promise<E7Config> {
  const host = (api as { baseURL?: string }).baseURL ?? "";
  if (loadedFor === host) return Promise.resolve(config());
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      setConfig(normalise(await api.get("/e7/config")));
      loadedFor = host;
    } catch (error) {
      console.debug("[e7] /e7/config unavailable, using defaults", error);
    } finally {
      inflight = undefined;
    }
    return config();
  })();
  return inflight;
}

/** Forget the loaded config (instance switch) and reload it. */
export function reloadE7Config(api: Http): Promise<E7Config> {
  loadedFor = undefined;
  return ensureE7Config(api);
}

/** Platform name shown on /app ("E7 Play" by default). */
export const brandName = () => config().brand.name;

/** Who receives donations and feedback ("Dynamic" by default). */
export const operatorName = () => config().brand.operator;

/** A configured link; undefined when the instance has none (hide the row then). */
export const e7Link = (key: E7LinkKey) => config().links[key];

/** Where "Powered by Stoat" points: the configured override or upstream. */
export const poweredBy = () => e7Link("powered_by") ?? STOAT_SOURCE;

/** Load the config for the current instance (once) and return the accessors. */
export function useE7Config() {
  const instance = useInstance();
  const client = useClient();
  // Read once on purpose: the config belongs to the instance, not to a render.
  const api = {
    get: (path: string) => (client().api as unknown as Http).get(path),
    baseURL: instance.apiUrl,
  };
  void ensureE7Config(api);
  return { config, brandName, operatorName, link: e7Link, poweredBy };
}
