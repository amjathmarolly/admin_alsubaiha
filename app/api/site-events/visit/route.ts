// One visit's steps for Admin -> Analytics -> Visitor activity. Staff, or someone on the Analytics list.
import { NextRequest, NextResponse } from "next/server"
import { maySeeAnalytics } from "@/lib/analytics-viewers"
import { visitTimeline } from "@/lib/site-analytics"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  if (!(await maySeeAnalytics())) return NextResponse.json({ error: "Please sign in again" }, { status: 401 })
  const session = request.nextUrl.searchParams.get("session") || ""
  if (!/^[a-z0-9]{8,16}$/i.test(session)) return NextResponse.json({ error: "Invalid visit" }, { status: 400 })
  try {
    return NextResponse.json({ steps: await visitTimeline(session) }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    console.error("GET /api/site-events/visit error:", (error as Error).message)
    return NextResponse.json({ error: "Failed to load" }, { status: 500 })
  }
}
