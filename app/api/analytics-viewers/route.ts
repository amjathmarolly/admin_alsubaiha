// Who can see only Admin -> Analytics. Administrators only (manage_team), read and write.
// GET: the list. POST { email }: add someone. DELETE ?id=: remove someone.
import { NextRequest, NextResponse } from "next/server"
import { addViewer, listViewers, removeViewer } from "@/lib/analytics-viewers"
import { requirePermission } from "@/lib/staff-permission"

export const dynamic = "force-dynamic"

async function answer() {
  const viewers = (await listViewers()).map((v) => ({ id: v.id, email: v.email, signedIn: Boolean(v.google_sub) }))
  return NextResponse.json({ viewers }, { headers: { "Cache-Control": "no-store" } })
}

const failed = (what: string, error: unknown) => {
  console.error(`${what} /api/analytics-viewers error:`, (error as Error).message)
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 })
}

export async function GET() {
  const denied = await requirePermission("manage_team")
  if (denied) return denied
  try {
    return await answer()
  } catch (e) {
    return failed("GET", e)
  }
}

export async function POST(request: NextRequest) {
  const denied = await requirePermission("manage_team")
  if (denied) return denied
  const body = await request.json().catch(() => null)
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : ""
  if (email.length > 190 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Please enter a valid email address" }, { status: 400 })
  }
  try {
    await addViewer(email)
    return await answer()
  } catch (e) {
    return failed("POST", e)
  }
}

export async function DELETE(request: NextRequest) {
  const denied = await requirePermission("manage_team")
  if (denied) return denied
  const id = Number(request.nextUrl.searchParams.get("id"))
  if (!Number.isInteger(id) || id < 1) return NextResponse.json({ error: "Not found" }, { status: 400 })
  try {
    await removeViewer(id)
    return await answer()
  } catch (e) {
    return failed("DELETE", e)
  }
}
