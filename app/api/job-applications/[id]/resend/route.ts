// Sends the notification email for an application again. Needs the manage_team permission.
import { NextRequest, NextResponse } from "next/server"
import { notifyApplication } from "@/lib/job-mail"
import { getApplication } from "@/lib/jobs"
import { requirePermission } from "@/lib/staff-permission"

export const dynamic = "force-dynamic"

export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requirePermission("manage_team")
  if (denied) return denied
  const { id } = await params
  const application = await getApplication(id).catch(() => null)
  if (!application) return NextResponse.json({ error: "This application no longer exists" }, { status: 404 })
  const result = await notifyApplication(application)
  return result.ok ? NextResponse.json({ ok: true, to: result.to }) : NextResponse.json({ error: result.error }, { status: 502 })
}
