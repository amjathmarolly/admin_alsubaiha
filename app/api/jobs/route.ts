// Jobs for alsubaiha.ae/careers (Admin -> Jobs). GET is public and returns open jobs only, without the
// notification email. ?all=1 adds drafts, closed jobs and counts for staff with the manage_team permission.
import { NextRequest, NextResponse } from "next/server"
import { listAllJobs, listOpenJobs, saveJob } from "@/lib/jobs"
import { revalidateWebsite } from "@/lib/seo"
import { requirePermission } from "@/lib/staff-permission"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  try {
    if (request.nextUrl.searchParams.get("all") === "1") {
      const denied = await requirePermission("manage_team")
      if (denied) return denied
      return NextResponse.json({ jobs: await listAllJobs() }, { headers: { "Cache-Control": "no-store" } })
    }
    return NextResponse.json({ jobs: await listOpenJobs() })
  } catch (error) {
    console.error("GET /api/jobs error:", (error as Error).message)
    return NextResponse.json({ error: "Failed to load" }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const denied = await requirePermission("manage_team")
  if (denied) return denied
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request" }, { status: 400 })
  try {
    const result = await saveJob(body)
    if (!result?.ok) return NextResponse.json({ error: result?.error ?? "Failed to save" }, { status: 400 })
    const revalidated = await revalidateWebsite()
    return NextResponse.json({ ok: true, id: result.id, slug: result.slug, revalidated }, { status: 201 })
  } catch (error) {
    console.error("POST /api/jobs error:", (error as Error).message)
    return NextResponse.json({ error: "Failed to save" }, { status: 500 })
  }
}
