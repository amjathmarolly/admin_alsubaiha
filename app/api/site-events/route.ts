// Website analytics events (see lib/site-analytics.ts). Public: the website's visitors send them.
// Sent with navigator.sendBeacon as text/plain, so browsers need no CORS preflight.
import { NextRequest, NextResponse } from "next/server"
import { cleanEvent, saveEvents } from "@/lib/site-analytics"

export const dynamic = "force-dynamic"

const ALLOWED_ORIGINS = /^https:\/\/(www\.)?alsubaiha\.ae$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/
const BOTS = /bot|crawl|spider|slurp|lighthouse|headless|pagespeed|preview|facebookexternalhit|bingpreview|python|curl|wget|node-fetch|axios/i

// A simple per-address limit so one script can't fill the table (kept in memory only).
const hits = new Map<string, { n: number; until: number }>()
function tooMany(key: string): boolean {
  const now = Date.now()
  const h = hits.get(key)
  if (!h || h.until < now) {
    if (hits.size > 5000) hits.clear()
    hits.set(key, { n: 1, until: now + 10 * 60_000 })
    return false
  }
  h.n += 1
  return h.n > 300
}

function cors(origin: string | null): Record<string, string> {
  return origin && ALLOWED_ORIGINS.test(origin)
    ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" }
    : {}
}

export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: cors(request.headers.get("origin")) })
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin")
  const headers = cors(origin)
  // Only the website (or a local copy) may send; bots and speed tests are not counted.
  if (!origin || !ALLOWED_ORIGINS.test(origin)) return new NextResponse(null, { status: 403 })
  if (BOTS.test(request.headers.get("user-agent") || "")) return new NextResponse(null, { status: 204, headers })
  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown"
  if (tooMany(ip)) return new NextResponse(null, { status: 429, headers })

  const raw = await request.text().catch(() => "")
  if (!raw || raw.length > 20_000) return new NextResponse(null, { status: 400, headers })
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return new NextResponse(null, { status: 400, headers })
  }
  const list = (Array.isArray(body) ? body : [body]).slice(0, 20)
  const events = list.map(cleanEvent).filter((e): e is NonNullable<typeof e> => e !== null)
  try {
    await saveEvents(events)
  } catch (error) {
    console.error("POST /api/site-events error:", (error as Error).message)
    return new NextResponse(null, { status: 500, headers })
  }
  return new NextResponse(null, { status: 204, headers })
}
