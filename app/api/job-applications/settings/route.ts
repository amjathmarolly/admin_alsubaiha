// Where applications are emailed, and whether the server can send email at all. POST sends a test email.
// Needs the manage_team permission. Never returns the mailbox password, only whether it is set.
import { NextRequest, NextResponse } from "next/server"
import { emailConfigured, sendEmail } from "@/lib/email"
import { defaultNotifyEmail, saveDefaultNotifyEmail } from "@/lib/jobs"
import { requirePermission } from "@/lib/staff-permission"

export const dynamic = "force-dynamic"

async function state() {
  const email = await defaultNotifyEmail()
  return { email, configured: emailConfigured(), sendsFrom: process.env.EMAIL_USER || null, goesTo: email }
}

export async function GET() {
  const denied = await requirePermission("manage_team")
  if (denied) return denied
  try {
    return NextResponse.json(await state(), { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    console.error("GET job settings error:", (error as Error).message)
    return NextResponse.json({ error: "Failed to load" }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  const denied = await requirePermission("manage_team")
  if (denied) return denied
  const body = await request.json().catch(() => null)
  try {
    const result = await saveDefaultNotifyEmail(body?.email)
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
    return NextResponse.json(await state())
  } catch (error) {
    console.error("PUT job settings error:", (error as Error).message)
    return NextResponse.json({ error: "Failed to save" }, { status: 500 })
  }
}

export async function POST() {
  const denied = await requirePermission("manage_team")
  if (denied) return denied
  try {
    const { configured, goesTo } = await state()
    if (!configured) return NextResponse.json({ error: "Email is not set up on the server yet (EMAIL_USER and EMAIL_PASSWORD)" }, { status: 400 })
    await sendEmail({
      to: goesTo,
      subject: "Test: job applications will arrive here",
      text: "This is a test from Admin -> Jobs. New job applications will be sent to this address with the CV attached.",
      html: "<p>This is a test from Admin &rarr; Jobs.</p><p>New job applications will be sent to this address with the CV attached.</p>",
    })
    return NextResponse.json({ ok: true, to: goesTo })
  } catch (error) {
    return NextResponse.json({ error: `The test email could not be sent: ${(error as Error).message}` }, { status: 502 })
  }
}
