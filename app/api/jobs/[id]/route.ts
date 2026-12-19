// GET is public and takes the job's website address (slug): open and closed jobs, 404 for drafts and
// unknown addresses. PUT and DELETE take the job's id and need the manage_team permission.
import { NextRequest, NextResponse } from "next/server"
import { deleteJob, getPublicJob, saveJob } from "@/lib/jobs"
import { revalidateWebsite } from "@/lib/seo"
import { requirePermission } from "@/lib/staff-permission"

export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, { params }: Ctx) {
  const { id } = await params
  try {
    const job = await getPublicJob(id)
    return job ? NextResponse.json(job) : NextResponse.json({ error: "Not found" }, { status: 404 })
  } catch (error) {
    console.error("GET /api/jobs/[id] error:", (error as Error).message)
    return NextResponse.json({ error: "Failed to load" }, { status: 500 })
  }
}

export async function PUT(request: NextRequest, { params }: Ctx) {
  const denied = await requirePermission("manage_team")
  if (denied) return denied
  const { id } = await params
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request" }, { status: 400 })
  try {
    const result = await saveJob(body, id)
    if (!result) return NextResponse.json({ error: "This job no longer exists" }, { status: 404 })
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
    const revalidated = await revalidateWebsite()
    return NextResponse.json({ ok: true, id, slug: result.slug, revalidated })
  } catch (error) {
    console.error("PUT /api/jobs error:", (error as Error).message)
    return NextResponse.json({ error: "Failed to save" }, { status: 500 })
  }
}

export async function DELETE(_request: NextRequest, { params }: Ctx) {
  const denied = await requirePermission("manage_team")
  if (denied) return denied
  const { id } = await params
  try {
    await deleteJob(id)
    return NextResponse.json({ ok: true, revalidated: await revalidateWebsite() })
  } catch (error) {
    console.error("DELETE /api/jobs error:", (error as Error).message)
    return NextResponse.json({ error: "Failed to delete" }, { status: 500 })
  }
}
