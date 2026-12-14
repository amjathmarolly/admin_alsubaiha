/**
 * Website analytics kept in our own database (Admin -> Analytics).
 * The website sends one small event per page view and per WhatsApp / phone / email tap.
 * Nothing personal is stored: no IP address, name, phone number or message, only an anonymous
 * random visitor number the browser makes up, the page, and where the visit came from.
 * The table is created on first use, like the SEO and content tables.
 */
import { query } from "@/lib/db/config"
import type { RowDataPacket } from "mysql2"

const OPTS = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
let ready: Promise<unknown> | null = null

export function ensureAnalyticsTable(): Promise<unknown> {
  ready ??= query(`CREATE TABLE IF NOT EXISTS site_events (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      created_at DATETIME NOT NULL,
      type VARCHAR(12) NOT NULL,
      path VARCHAR(300) NOT NULL,
      page_type VARCHAR(40) NULL,
      source VARCHAR(60) NULL,
      item VARCHAR(120) NULL,
      visitor CHAR(16) NOT NULL,
      session CHAR(16) NOT NULL,
      channel VARCHAR(40) NOT NULL,
      referrer VARCHAR(120) NULL,
      utm_source VARCHAR(60) NULL,
      utm_medium VARCHAR(60) NULL,
      utm_campaign VARCHAR(100) NULL,
      device VARCHAR(10) NOT NULL,
      seconds INT NULL,
      KEY idx_time (created_at),
      KEY idx_session (session),
      KEY idx_type_time (type, created_at)
    ) ${OPTS}`).catch((e) => {
    ready = null
    throw e
  })
  return ready
}

// "leave" is sent when the visitor leaves a page, with the seconds they spent on it.
export const EVENT_TYPES = ["pageview", "leave", "whatsapp", "phone", "email"] as const
export type EventType = (typeof EVENT_TYPES)[number]

export interface SiteEvent {
  type: EventType
  path: string
  page_type: string | null
  source: string | null
  item: string | null
  visitor: string
  session: string
  channel: string
  referrer: string | null
  utm_source: string | null
  utm_medium: string | null
  utm_campaign: string | null
  device: "mobile" | "tablet" | "desktop"
  seconds: number | null
}

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null
  const t = v.replace(/[\u0000-\u001f]/g, "").trim()
  return t ? t.slice(0, max) : null
}
const id16 = (v: unknown): string | null => (typeof v === "string" && /^[a-z0-9]{8,16}$/i.test(v) ? v : null)

/** Our own site, Google, Snapchat... from the campaign tags or the referring site. */
export function channelOf(utmSource: string | null, utmMedium: string | null, referrer: string | null, hasGclid: boolean): string {
  const s = (utmSource || "").toLowerCase()
  const m = (utmMedium || "").toLowerCase()
  const r = (referrer || "").toLowerCase()
  const paid = /cpc|ppc|paid|ads?$|display|sponsored/.test(m)
  const pick = (name: string) => (paid ? `${name} Ads` : name)
  if (hasGclid) return "Google Ads"
  if (s || m) {
    if (/snap/.test(s)) return pick("Snapchat")
    if (/insta|ig\b/.test(s)) return pick("Instagram")
    if (/face|fb\b|meta/.test(s)) return pick("Facebook")
    if (/tiktok/.test(s)) return pick("TikTok")
    if (/google/.test(s)) return pick("Google")
    if (/whatsapp|wa\b/.test(s)) return "WhatsApp share"
    if (/mail|newsletter/.test(s + m)) return "Email"
    return pick(s ? s.charAt(0).toUpperCase() + s.slice(1, 30) : "Campaign")
  }
  if (!r) return "Direct"
  if (/snapchat/.test(r)) return "Snapchat"
  if (/instagram/.test(r)) return "Instagram"
  if (/facebook|fb\.com|messenger/.test(r)) return "Facebook"
  if (/tiktok/.test(r)) return "TikTok"
  if (/google\./.test(r)) return "Google search"
  if (/bing\.|duckduckgo|yahoo\.|yandex|ecosia/.test(r)) return "Other search"
  if (/chatgpt|openai|perplexity|claude\.ai|gemini|copilot/.test(r)) return "AI assistants"
  if (/whatsapp|wa\.me/.test(r)) return "WhatsApp share"
  if (/youtube|youtu\.be/.test(r)) return "YouTube"
  if (/linkedin|lnkd/.test(r)) return "LinkedIn"
  return "Other websites"
}

/** Checks one event from the website; null when it is not usable. */
export function cleanEvent(raw: unknown): SiteEvent | null {
  if (!raw || typeof raw !== "object") return null
  const e = raw as Record<string, unknown>
  const type = EVENT_TYPES.find((t) => t === e.type)
  const path = text(e.path, 300)
  const visitor = id16(e.visitor)
  const session = id16(e.session)
  if (!type || !path || !path.startsWith("/") || !visitor || !session) return null
  let referrer = text(e.referrer, 200)
  if (referrer) {
    try {
      referrer = new URL(referrer.includes("://") ? referrer : `https://${referrer}`).hostname.replace(/^www\./, "").slice(0, 120)
    } catch {
      referrer = null
    }
  }
  if (referrer && /(^|\.)alsubaiha\.ae$/.test(referrer)) referrer = null
  const utm_source = text(e.utm_source, 60)
  const utm_medium = text(e.utm_medium, 60)
  const utm_campaign = text(e.utm_campaign, 100)
  const device = e.device === "mobile" || e.device === "tablet" ? e.device : "desktop"
  return {
    type,
    path: path.split("#")[0].split("?")[0] || "/",
    page_type: text(e.page_type, 40),
    source: text(e.source, 60),
    item: text(e.item, 120),
    visitor,
    session,
    channel: channelOf(utm_source, utm_medium, referrer, e.gclid === true),
    referrer,
    utm_source,
    utm_medium,
    utm_campaign,
    device,
    seconds: type === "leave" && typeof e.seconds === "number" && Number.isFinite(e.seconds) ? Math.min(7200, Math.max(0, Math.round(e.seconds))) : null,
  }
}

export async function saveEvents(events: SiteEvent[]): Promise<void> {
  if (!events.length) return
  await ensureAnalyticsTable()
  const cols = "(created_at, type, path, page_type, source, item, visitor, session, channel, referrer, utm_source, utm_medium, utm_campaign, device, seconds)"
  const marks = events.map(() => "(UTC_TIMESTAMP(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").join(", ")
  const params = events.flatMap((e) => [
    e.type, e.path, e.page_type, e.source, e.item, e.visitor, e.session, e.channel, e.referrer, e.utm_source, e.utm_medium, e.utm_campaign, e.device, e.seconds,
  ])
  await query(`INSERT INTO site_events ${cols} VALUES ${marks}`, params)
  // Keep about 18 months; tidy up now and then.
  if (Math.random() < 0.002) await query("DELETE FROM site_events WHERE created_at < UTC_TIMESTAMP() - INTERVAL 550 DAY").catch(() => {})
}

// ---------- report ----------

/** Dates are counted in UAE time. */
const LOCAL = "CONVERT_TZ(created_at, '+00:00', '+04:00')"

export interface Range {
  from: string // YYYY-MM-DD, UAE time, inclusive
  to: string // YYYY-MM-DD, UAE time, inclusive
}

type Row = RowDataPacket & Record<string, any>
const num = (v: unknown) => Number(v ?? 0) || 0

export async function report(range: Range) {
  await ensureAnalyticsTable()
  // UAE midnight is 20:00 UTC the day before; comparing created_at directly lets MySQL use the index.
  const where = `created_at >= DATE_SUB(?, INTERVAL 4 HOUR) AND created_at < DATE_SUB(DATE_ADD(?, INTERVAL 1 DAY), INTERVAL 4 HOUR)`
  const p = [range.from, range.to]
  const enquiry = "SUM(type='whatsapp') AS whatsapp, SUM(type='phone') AS phone, SUM(type='email') AS email"

  const [totals] = await query<Row[]>(
    `SELECT COUNT(DISTINCT CASE WHEN type='pageview' THEN visitor END) AS visitors,
            COUNT(DISTINCT CASE WHEN type='pageview' THEN session END) AS sessions,
            SUM(type='pageview') AS pageviews, ${enquiry},
            COUNT(DISTINCT CASE WHEN type='whatsapp' THEN session END) AS whatsapp_sessions,
            COUNT(DISTINCT CASE WHEN type IN ('whatsapp','phone','email') THEN session END) AS enquiry_sessions
       FROM site_events WHERE ${where}`,
    p,
  )
  const daily = await query<Row[]>(
    `SELECT DATE_FORMAT(${LOCAL}, '%Y-%m-%d') AS day,
            COUNT(DISTINCT CASE WHEN type='pageview' THEN visitor END) AS visitors,
            SUM(type='pageview') AS pageviews, ${enquiry}
       FROM site_events WHERE ${where} GROUP BY day ORDER BY day`,
    p,
  )
  const pages = await query<Row[]>(
    `SELECT path, MAX(page_type) AS page_type, SUM(type='pageview') AS views,
            COUNT(DISTINCT CASE WHEN type='pageview' THEN visitor END) AS visitors, ${enquiry},
            ROUND(AVG(CASE WHEN type='leave' THEN seconds END)) AS avg_seconds
       FROM site_events WHERE ${where} GROUP BY path
       ORDER BY (SUM(type IN ('whatsapp','phone','email'))) DESC, views DESC LIMIT 50`,
    p,
  )
  const buttons = await query<Row[]>(
    `SELECT type, COALESCE(source, 'link') AS source, COUNT(*) AS clicks
       FROM site_events WHERE ${where} AND type IN ('whatsapp','phone','email') GROUP BY type, source ORDER BY clicks DESC LIMIT 30`,
    p,
  )
  const channels = await query<Row[]>(
    `SELECT channel, COUNT(DISTINCT CASE WHEN type='pageview' THEN visitor END) AS visitors,
            COUNT(DISTINCT CASE WHEN type='pageview' THEN session END) AS sessions,
            SUM(type='pageview') AS pageviews, ${enquiry}
       FROM site_events WHERE ${where} GROUP BY channel ORDER BY visitors DESC LIMIT 30`,
    p,
  )
  const campaigns = await query<Row[]>(
    `SELECT COALESCE(utm_source, '') AS utm_source, COALESCE(utm_campaign, '') AS utm_campaign,
            COUNT(DISTINCT CASE WHEN type='pageview' THEN visitor END) AS visitors, ${enquiry}
       FROM site_events WHERE ${where} AND (utm_source IS NOT NULL OR utm_campaign IS NOT NULL)
       GROUP BY utm_source, utm_campaign ORDER BY visitors DESC LIMIT 30`,
    p,
  )
  const devices = await query<Row[]>(
    `SELECT device, COUNT(DISTINCT CASE WHEN type='pageview' THEN visitor END) AS visitors, ${enquiry}
       FROM site_events WHERE ${where} GROUP BY device ORDER BY visitors DESC`,
    p,
  )
  const recent = await query<Row[]>(
    `SELECT DATE_FORMAT(${LOCAL}, '%Y-%m-%d %H:%i') AS at, type, path, source, item, channel, device
       FROM site_events WHERE ${where} AND type IN ('whatsapp','phone','email') ORDER BY id DESC LIMIT 25`,
    p,
  )

  // The latest visits, newest first, for "Visitor activity".
  const visits = await query<Row[]>(
    `SELECT session, MAX(visitor) AS visitor, DATE_FORMAT(CONVERT_TZ(MIN(created_at), '+00:00', '+04:00'), '%Y-%m-%d %H:%i') AS started,
            TIMESTAMPDIFF(SECOND, MIN(created_at), MAX(created_at)) AS span,
            SUBSTRING_INDEX(GROUP_CONCAT(channel ORDER BY id), ',', 1) AS channel,
            SUBSTRING_INDEX(GROUP_CONCAT(COALESCE(utm_campaign, '') ORDER BY id), ',', 1) AS campaign,
            MAX(device) AS device,
            SUBSTRING_INDEX(GROUP_CONCAT(CASE WHEN type='pageview' THEN path END ORDER BY id SEPARATOR ' '), ' ', 1) AS landing,
            SUM(type='pageview') AS pages, ${enquiry}
       FROM site_events WHERE ${where} GROUP BY session ORDER BY MAX(id) DESC LIMIT 100`,
    p,
  )
  const returning = visits.length
    ? await query<Row[]>(
        `SELECT visitor, COUNT(DISTINCT session) AS visits FROM site_events WHERE visitor IN (${visits.map(() => "?").join(",")}) GROUP BY visitor`,
        visits.map((v) => v.visitor),
      )
    : []
  const visitsBy = new Map(returning.map((r) => [r.visitor, num(r.visits)]))

  const t = totals || {}
  const sessions = num(t.sessions)
  return {
    range,
    totals: {
      visitors: num(t.visitors),
      sessions,
      pageviews: num(t.pageviews),
      whatsapp: num(t.whatsapp),
      phone: num(t.phone),
      email: num(t.email),
      // Share of visits in which someone tapped WhatsApp, phone or email.
      enquiryRate: sessions ? Math.round((num(t.enquiry_sessions) / sessions) * 1000) / 10 : 0,
    },
    daily: daily.map((r) => ({ day: r.day, visitors: num(r.visitors), pageviews: num(r.pageviews), whatsapp: num(r.whatsapp), phone: num(r.phone), email: num(r.email) })),
    pages: pages.map((r) => ({ path: r.path, pageType: r.page_type, views: num(r.views), visitors: num(r.visitors), avgSeconds: r.avg_seconds == null ? null : num(r.avg_seconds), whatsapp: num(r.whatsapp), phone: num(r.phone), email: num(r.email) })),
    buttons: buttons.map((r) => ({ type: r.type, source: r.source, clicks: num(r.clicks) })),
    channels: channels.map((r) => ({ channel: r.channel, visitors: num(r.visitors), sessions: num(r.sessions), pageviews: num(r.pageviews), whatsapp: num(r.whatsapp), phone: num(r.phone), email: num(r.email) })),
    campaigns: campaigns.map((r) => ({ source: r.utm_source, campaign: r.utm_campaign, visitors: num(r.visitors), whatsapp: num(r.whatsapp), phone: num(r.phone), email: num(r.email) })),
    devices: devices.map((r) => ({ device: r.device, visitors: num(r.visitors), whatsapp: num(r.whatsapp), phone: num(r.phone), email: num(r.email) })),
    visits: visits.map((r) => ({
      session: r.session,
      visitor: r.visitor,
      visitNumber: visitsBy.get(r.visitor) ?? 1,
      started: r.started,
      minutes: Math.round(num(r.span) / 6) / 10,
      channel: r.channel,
      campaign: r.campaign || null,
      device: r.device,
      landing: r.landing || null,
      pages: num(r.pages),
      whatsapp: num(r.whatsapp),
      phone: num(r.phone),
      email: num(r.email),
    })),
    recent: recent.map((r) => ({ at: r.at, type: r.type, path: r.path, source: r.source, item: r.item, channel: r.channel, device: r.device })),
  }
}

export type AnalyticsReport = Awaited<ReturnType<typeof report>>

/** Every step of one visit, in order: pages opened, time spent, taps. */
export async function visitTimeline(session: string) {
  await ensureAnalyticsTable()
  const rows = await query<Row[]>(
    `SELECT DATE_FORMAT(${LOCAL}, '%H:%i:%s') AS at, type, path, source, item, seconds
       FROM site_events WHERE session = ? ORDER BY id LIMIT 300`,
    [session],
  )
  return rows.map((r) => ({ at: r.at, type: r.type, path: r.path, source: r.source, item: r.item, seconds: r.seconds == null ? null : num(r.seconds) }))
}
