/**
 * Who may call which /api route. Checked for every request in proxy.ts.
 *
 * Default: staff only. A route is open without sign-in only when it is listed
 * here, so a new route is private until someone decides otherwise.
 */
export type Access =
  /** Anyone (the route may still check a key or secret itself). */
  | "public"
  /** A signed-in customer or staff member; the route limits customers to their own data. */
  | "customer"
  /** A signed-in staff member. */
  | "staff"
  /** Switched off on the live site. */
  | "disabled"

/** Read by the website (and the browser) without sign-in. */
const PUBLIC_READ = [
  /^\/api\/products(\/.*)?$/,
  /^\/api\/categories(\/.*)?$/,
  /^\/api\/projects(\/.*)?$/,
  /^\/api\/designers(\/[^/]+)?$/,
  /^\/api\/faqs(\/.*)?$/,
  /^\/api\/factory-videos(\/.*)?$/,
  /^\/api\/our-work(\/.*)?$/,
  /^\/api\/blogs(\/.*)?$/,
  /^\/api\/atelier-items\/public$/,
  /^\/api\/membership-plans(\/[^/]+)?$/,
  /^\/api\/materials$/,
  /^\/api\/seo$/,
  /^\/api\/seo\/(site|structured-data|sitemap|settings)$/,
  /^\/api\/jobs(\/[^/]+)?$/, // open jobs for /careers; applications are NOT under this path
  /^\/api\/health$/,
]

/** Sign-in flow: each route checks what it needs itself. */
const AUTH_OPEN = /^\/api\/auth\/(login|logout|me|signup|verify-email|verify-otp|change-password|google)$/

/** Server-to-server routes protected by their own shared key. */
const KEYED = [
  { method: "POST", path: /^\/api\/seo\/404$/ }, // x-revalidate-secret
  { method: "GET", path: /^\/api\/internal\/monday-token$/ }, // INTERNAL_API_KEY
  { method: "POST", path: /^\/api\/client-logins\/sync$/ }, // CLIENT_SYNC_KEY, or an owner's session
]

/** Sent by the website's visitors without sign-in; the route checks the origin, skips bots and rate-limits. */
const PUBLIC_WRITE = [
  { method: "POST", path: /^\/api\/site-events$/ }, // Admin -> Analytics counter
  { method: "POST", path: /^\/api\/job-applications$/ }, // apply form on /careers (sending only; reading needs manage_team)
]

/** One-off database setup routes. Some of them drop tables. */
const DISABLED = [/^\/api\/setup(\/.*)?$/, /^\/api\/setup-db(\/.*)?$/, /^\/api\/designers\/setup$/]

/** Routes a session that must change its password can still use. */
export const PASSWORD_CHANGE_ALLOWED = /^\/api\/auth\/(me|logout|change-password)$/

/** The only routes an "Analytics only" session can use, besides the public ones above. */
export const analyticsScopeAllows = (method: string, path: string): boolean =>
  method.toUpperCase() === "GET" && /^\/api\/site-events\/(summary|visit)\/?$/.test(path)

export function accessFor(method: string, rawPath: string): Access {
  const path = rawPath.length > 1 ? rawPath.replace(/\/+$/, "") : rawPath
  const m = method.toUpperCase()
  if (m === "OPTIONS") return "public"
  if (DISABLED.some((r) => r.test(path))) return "disabled"
  if (AUTH_OPEN.test(path)) return "public"
  if (KEYED.some((k) => k.method === m && k.path.test(path))) return "public"
  if (PUBLIC_WRITE.some((k) => k.method === m && k.path.test(path))) return "public"
  if ((m === "GET" || m === "HEAD") && PUBLIC_READ.some((r) => r.test(path))) return "public"
  if (m === "GET" && path === "/api/orders") return "customer"
  return "staff"
}
