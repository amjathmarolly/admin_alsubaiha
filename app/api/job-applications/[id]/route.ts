// One application: change its status or delete it (with its CV). Needs the manage_team permission.
import { NextRequest, NextResponse } from "next/server"
import { deleteApplication, setApplicationStatus } from "@/lib/jobs"
import { requirePermission } from "@/lib/staff-permission"

export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ id: string }> }

export async function PUT(request: NextRequest, { params }: Ctx) {
  const denied = await requirePermission("manage_team")
  if (denied) return denied
  const { id } = await params
  const body = await request.json().catch(() => null)
  try {
    const result = await setApplicationStatus(id, body?.status)
    if (result === "missing") return NextResponse.json({ error: "This application no longer exists" }, { status: 404 })
    if (result === "invalid") return NextResponse.json({ error: "Unknown status" }, { status: 400 })
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error("PUT /api/job-applications error:", (error as Error).message)
    return NextResponse.json({ error: "Failed to save" }, { status: 500 })
  }
}

export async function DELETE(_request: NextRequest, { params }: Ctx) {
  const denied = await requirePermission("manage_team")
  if (denied) return denied
  const { id } = await params
  try {
    return (await deleteApplication(id))
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ error: "This application no longer exists" }, { status: 404 })
  } catch (error) {
    console.error("DELETE /api/job-applications error:", (error as Error).message)
    return NextResponse.json({ error: "Failed to delete" }, { status: 500 })
  }
}
