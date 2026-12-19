/** The email the owner gets for each application, with the CV attached. */
import { emailConfigured, sendEmail } from "@/lib/email"
import { defaultNotifyEmail, readCv, setMailResult, type Application } from "@/lib/jobs"
import { query } from "@/lib/db/config"
import type { RowDataPacket } from "mysql2"

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
const adminUrl = () => (process.env.NEXT_PUBLIC_APP_URL || "https://admin.alsubaiha.ae").replace(/\/$/, "")

/** UAE mobile numbers typed as 05x become 9715x; anything else is used as typed. Digits only. */
export const whatsappDigits = (phone: string): string => {
  const d = phone.replace(/\D/g, "").replace(/^00/, "")
  return /^05\d{8}$/.test(d) ? `971${d.slice(1)}` : /^5\d{8}$/.test(d) ? `971${d}` : d
}

/** The job's own address, otherwise the one in Admin -> Jobs -> Email. */
async function recipient(a: Application): Promise<string> {
  if (a.jobId) {
    const [j] = await query<RowDataPacket[]>("SELECT notify_email FROM jobs WHERE id = ?", [a.jobId])
    if (j?.notify_email) return String(j.notify_email)
  }
  return defaultNotifyEmail()
}

export function applicationEmail(a: Application): { subject: string; html: string; text: string } {
  const role = a.jobTitle || "General application"
  const rows: [string, string][] = [
    ["Job", role],
    ["Name", a.name],
    ["Phone", a.phone],
    ...(a.email ? ([["Email", a.email]] as [string, string][]) : []),
    ["CV", `${a.cvName} (attached)`],
  ]
  const link = `${adminUrl()}/jobs?tab=applications`
  const wa = `https://wa.me/${whatsappDigits(a.phone)}`
  return {
    subject: `Job application: ${role} - ${a.name}`.replace(/\s+/g, " ").slice(0, 180),
    text: [...rows.map(([k, v]) => `${k}: ${v}`), ...(a.message ? ["", a.message] : []), "", `WhatsApp: ${wa}`, `All applications: ${link}`].join("\n"),
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1c2b4a;max-width:560px">
<p style="font-size:19px;margin:0 0 14px"><strong>New job application</strong></p>
<table cellpadding="0" cellspacing="0" style="border-collapse:collapse">${rows
      .map(([k, v]) => `<tr><td style="padding:5px 18px 5px 0;color:#777;vertical-align:top">${k}</td><td style="padding:5px 0"><strong>${esc(v)}</strong></td></tr>`)
      .join("")}</table>
${a.message ? `<p style="margin:16px 0;padding:12px 14px;background:#f7f2ea;white-space:pre-wrap">${esc(a.message)}</p>` : ""}
<p style="margin:18px 0"><a href="${wa}" style="color:#0b6b3a">Chat on WhatsApp</a> &nbsp;|&nbsp; <a href="${link}" style="color:#1c2b4a">See all applications</a></p>
</div>`,
  }
}

/** Sends (or re-sends) the email and records the result. Never throws: the application is already saved. */
export async function notifyApplication(a: Application): Promise<{ ok: boolean; error?: string; to?: string }> {
  let to = ""
  try {
    to = await recipient(a)
    if (!emailConfigured()) throw new Error("Email is not set up on the server yet (EMAIL_USER and EMAIL_PASSWORD)")
    const cv = await readCv(a)
    if (!cv) throw new Error("The CV file could not be read")
    await sendEmail({
      to,
      ...applicationEmail(a),
      ...(a.email ? { replyTo: a.email } : {}),
      attachments: [{ filename: a.cvName, content: cv, contentType: a.cvType }],
    })
    await setMailResult(a.id, "sent", to, null)
    return { ok: true, to }
  } catch (error) {
    const message = (error as Error).message || "Unknown error"
    await setMailResult(a.id, "failed", to || null, message).catch(() => {})
    return { ok: false, error: message, to }
  }
}
