// Admin -> Analytics report. Staff, or someone on the Analytics list.
import { NextRequest, NextResponse } from "next/server"
import { maySeeAnalytics } from "@/lib/analytics-viewers"
import { report } from "@/lib/site-analytics"

export const dynamic = "force-dynamic"

const DAY = /^\d{4}-\d{2}-\d{2}$/
/** Today's date in the UAE (UTC+4). */
const uaeDay = (offsetDays = 0) => new Date(Date.now() + 4 * 3600_000 - offsetDays * 86400_000).toISOString().slice(0, 10)

export async function GET(request: NextRequest) {
  if (!(await maySeeAnalytics())) return NextResponse.json({ error: "Please sign in again" }, { status: 401 })
  const sp = request.nextUrl.searchParams
  const days = Math.min(400, Math.max(1, Number(sp.get("days")) || 30))
  let from = sp.get("from") || ""
  let to = sp.get("to") || ""
  if (!DAY.test(to)) to = uaeDay()
  if (!DAY.test(from)) from = uaeDay(days - 1)
  if (from > to) [from, to] = [to, from]
  try {
    return NextResponse.json(await report({ from, to }), { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    console.error("GET /api/site-events/summary error:", (error as Error).message)
    return NextResponse.json({ error: "Failed to load" }, { status: 500 })
  }
}
