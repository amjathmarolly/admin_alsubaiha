// Downloads an applicant's CV. Needs the manage_team permission; always a download, never opened in the page.
import { NextRequest, NextResponse } from "next/server"
import { getApplication, readCv } from "@/lib/jobs"
import { requirePermission } from "@/lib/staff-permission"

export const dynamic = "force-dynamic"

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requirePermission("manage_team")
  if (denied) return denied
  const { id } = await params
  try {
    const application = await getApplication(id)
    const file = application && (await readCv(application))
    if (!application || !file) return NextResponse.json({ error: "CV not found" }, { status: 404 })
    const ascii = application.cvName.replace(/[^\x20-\x7e]+/g, "_").replace(/["\\]/g, "")
    const encoded = encodeURIComponent(application.cvName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
    return new NextResponse(new Uint8Array(file), {
      headers: {
        "Content-Type": application.cvType,
        "Content-Length": String(file.length),
        "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": "private, no-store",
      },
    })
  } catch (error) {
    console.error("GET CV error:", (error as Error).message)
    return NextResponse.json({ error: "Failed to load" }, { status: 500 })
  }
}
