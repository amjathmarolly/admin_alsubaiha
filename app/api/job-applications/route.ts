// POST: the apply form on alsubaiha.ae/careers (public: checks the origin, limits, and the file itself).
// GET: the list of applicants, only for staff with the manage_team permission.
import { after, NextRequest, NextResponse } from "next/server"
import { cvFileName, cvTypeOf, MAX_CV_BYTES } from "@/lib/job-files"
import { notifyApplication } from "@/lib/job-mail"
import { cleanApplicant, getPublicJob, listApplications, saveApplication, tooManyToday } from "@/lib/jobs"
import { requirePermission } from "@/lib/staff-permission"

export const dynamic = "force-dynamic"

// Test copies of the website on a computer may only send here when the server says so (never on the live admin).
const ALLOWED_ORIGINS =
  process.env.ALLOW_LOCAL_APPLICATIONS === "1" ? /^http:\/\/localhost(:\d+)?$/ : /^https:\/\/(www\.)?alsubaiha\.ae$/
const MAX_BODY = MAX_CV_BYTES + 100 * 1024

// Per address, kept in memory. Generous because many phones in the UAE share one address.
const hits = new Map<string, { n: number; until: number }>()
function tooMany(key: string): boolean {
  const now = Date.now()
  const h = hits.get(key)
  if (!h || h.until < now) {
    if (hits.size > 5000) hits.clear()
    hits.set(key, { n: 1, until: now + 60 * 60_000 })
    return false
  }
  h.n += 1
  return h.n > 30
}

// The Access-Control-Allow-Origin header the website needs comes from next.config.mjs.
const refuse = (status: number, error: string, field?: string) => NextResponse.json({ error, ...(field ? { field } : {}) }, { status })
const BUSY = "We could not take your application right now. Please try again later."

export async function GET() {
  const denied = await requirePermission("manage_team")
  if (denied) return denied
  try {
    return NextResponse.json(await listApplications(), { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    console.error("GET /api/job-applications error:", (error as Error).message)
    return refuse(500, "Failed to load")
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin")
  if (!origin || !ALLOWED_ORIGINS.test(origin)) return refuse(403, "Please apply on alsubaiha.ae/careers")
  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown"
  if (tooMany(ip)) return refuse(429, BUSY)
  // Refuses a big file before reading it. Some servers leave the length out; the file itself is checked below.
  if (Number(request.headers.get("content-length")) > MAX_BODY) return refuse(413, "Your CV is larger than 5 MB. Please send a smaller file.", "cv")

  const form = await request.formData().catch(() => null)
  if (!form) return refuse(400, "The form did not arrive complete. Please try again.")
  // Hidden from people; only scripts fill it in.
  if (form.get("hp_ref")) return refuse(400, BUSY)
  if (form.get("consent") !== "yes") return refuse(400, "Please tick the box so we may read your CV", "consent")
  const checked = cleanApplicant({
    name: form.get("name"),
    phone: form.get("phone"),
    email: form.get("email"),
    message: form.get("message"),
    wantedJob: form.get("wantedJob"),
  })
  if (!checked.ok) return refuse(400, checked.error, checked.field)

  const file = form.get("cv")
  if (!(file instanceof File) || !file.size) return refuse(400, "Please add your CV", "cv")
  if (file.size > MAX_CV_BYTES) return refuse(413, "Your CV is larger than 5 MB. Please send a smaller file.", "cv")
  const data = Buffer.from(await file.arrayBuffer())
  const type = cvTypeOf(file.name, data)
  if (!type) return refuse(415, "We could not open this file. Please send a PDF, a Word file or a clear photo (JPG or PNG).", "cv")

  try {
    const slug = form.get("job")
    const job = typeof slug === "string" && slug ? await getPublicJob(slug) : null
    // Checked here too: the website's copy of the page can be a minute old.
    if (slug && !job?.open) return refuse(410, "This job has just closed. You can still send us your CV on the careers page.", "closed")
    if (await tooManyToday()) {
      console.error("[jobs] daily limit of applications reached")
      return refuse(429, BUSY)
    }
    const application = await saveApplication(checked.applicant, job, {
      name: cvFileName(checked.applicant.name, job?.title ?? checked.applicant.wantedJob ?? "", type.ext),
      mime: type.mime,
      data,
    })
    // The applicant gets the answer at once; the email follows. The application is already safe.
    after(() => notifyApplication(application))
    return NextResponse.json({ ok: true }, { status: 201 })
  } catch (error) {
    console.error("POST /api/job-applications error:", (error as Error).message)
    return refuse(500, BUSY)
  }
}
