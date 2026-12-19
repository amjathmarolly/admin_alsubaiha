/**
 * Job portal: the jobs shown at alsubaiha.ae/careers and the applications sent from there.
 * Admin -> Jobs. Tables are created on first use, like the SEO, content and analytics tables.
 *
 * Applications and CVs are personal data: they are stored in the database only (never in /uploads,
 * which is public) and are read only through routes that check the manage_team permission.
 */
import { randomUUID } from "crypto"
import type { ResultSetHeader, RowDataPacket } from "mysql2"
import { query, transaction } from "@/lib/db/config"

const OPTS = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
let ready: Promise<unknown> | null = null

export function ensureJobTables(): Promise<unknown> {
  ready ??= (async () => {
    await query(`CREATE TABLE IF NOT EXISTS jobs (
      id VARCHAR(36) PRIMARY KEY,
      slug VARCHAR(160) NOT NULL,
      title VARCHAR(120) NOT NULL,
      department VARCHAR(80) NULL,
      employment_type VARCHAR(20) NOT NULL DEFAULT 'FULL_TIME',
      at_workshop TINYINT NOT NULL DEFAULT 1,
      city VARCHAR(80) NOT NULL,
      emirate VARCHAR(40) NOT NULL,
      openings INT NULL,
      salary_min INT NULL,
      salary_max INT NULL,
      experience_years INT NULL,
      summary TEXT NULL,
      responsibilities TEXT NULL,
      requirements TEXT NULL,
      benefits TEXT NULL,
      image VARCHAR(500) NULL,
      image_alt VARCHAR(300) NULL,
      closing_date VARCHAR(10) NULL,
      notify_email VARCHAR(200) NULL,
      status VARCHAR(10) NOT NULL DEFAULT 'draft',
      published_at VARCHAR(30) NULL,
      changed_at VARCHAR(30) NOT NULL,
      created_at VARCHAR(30) NOT NULL,
      UNIQUE KEY uq_job_slug (slug)
    ) ${OPTS}`)
    await query(`CREATE TABLE IF NOT EXISTS job_applications (
      id VARCHAR(36) PRIMARY KEY,
      job_id VARCHAR(36) NULL,
      job_title VARCHAR(120) NULL,
      name VARCHAR(120) NOT NULL,
      phone VARCHAR(30) NOT NULL,
      email VARCHAR(200) NULL,
      message TEXT NULL,
      cv_name VARCHAR(200) NOT NULL,
      cv_type VARCHAR(100) NOT NULL,
      cv_size INT NOT NULL,
      status VARCHAR(12) NOT NULL DEFAULT 'new',
      mail_status VARCHAR(10) NOT NULL DEFAULT 'pending',
      mail_to VARCHAR(200) NULL,
      mail_error VARCHAR(300) NULL,
      created_at VARCHAR(30) NOT NULL,
      KEY idx_job (job_id),
      KEY idx_created (created_at)
    ) ${OPTS}`)
    // The CV itself, in parts, so a small max_allowed_packet on shared hosting can't refuse a 5 MB file.
    await query(`CREATE TABLE IF NOT EXISTS job_application_cv (
      application_id VARCHAR(36) NOT NULL,
      part INT NOT NULL,
      data MEDIUMBLOB NOT NULL,
      PRIMARY KEY (application_id, part)
    ) ${OPTS}`)
  })().catch((e) => {
    ready = null
    throw e
  })
  return ready
}

// ---------- helpers ----------

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null
  const t = v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim()
  return t ? t.slice(0, max) : null
}
/** One line of text. */
const line = (v: unknown, max: number) => text(typeof v === "string" ? v.replace(/\s+/g, " ") : v, max)
const int = (v: unknown, min: number, max: number): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : null
}
export const isEmail = (v: string) => v.length <= 200 && /^[^\s<>@",;:()]+@[^\s<>@",;:()]+\.[^\s<>@",;:()]{2,}$/.test(v)
/** Today's date in the UAE (UTC+4). */
export const uaeToday = () => new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10)
/** "Sofa Upholsterer" + "Sharjah" -> "sofa-upholsterer-sharjah" */
export const jobSlug = (title: string, city: string): string => {
  const part = (s: string) => s.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
  const t = part(title)
  const c = part(city)
  return (c && !t.split("-").join(" ").includes(c.split("-").join(" ")) ? `${t}-${c}` : t).slice(0, 120).replace(/-+$/, "") || "job"
}

// ---------- jobs ----------

export const EMPLOYMENT_TYPES = ["FULL_TIME", "PART_TIME", "CONTRACTOR", "TEMPORARY", "INTERN"] as const
export const EMIRATES = ["Abu Dhabi", "Dubai", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah"] as const
export const JOB_STATUSES = ["draft", "active", "closed"] as const
export type JobStatus = (typeof JOB_STATUSES)[number]

/** What the website may read. Never add the notification email here. */
export interface PublicJob {
  id: string
  slug: string
  title: string
  department: string | null
  employmentType: string
  /** True: the Al Sajaa workshop in Sharjah. */
  atWorkshop: boolean
  city: string
  emirate: string
  openings: number | null
  /** Monthly pay in AED, only when the owner filled it in. */
  salaryMin: number | null
  salaryMax: number | null
  /** null = not stated, 0 = no experience needed. */
  experienceYears: number | null
  summary: string | null
  responsibilities: string[]
  requirements: string[]
  benefits: string[]
  image: string | null
  imageAlt: string | null
  /** Last day to apply (YYYY-MM-DD, UAE time), or null. */
  closingDate: string | null
  publishedAt: string
  updatedAt: string
  status: "active" | "closed"
  /** False once closed or past the closing date. */
  open: boolean
}

export interface AdminJob extends Omit<PublicJob, "status" | "publishedAt"> {
  status: JobStatus
  publishedAt: string | null
  notifyEmail: string | null
  applications: number
  newApplications: number
}

interface JobRow extends RowDataPacket {
  id: string
  slug: string
  title: string
  department: string | null
  employment_type: string
  at_workshop: number
  city: string
  emirate: string
  openings: number | null
  salary_min: number | null
  salary_max: number | null
  experience_years: number | null
  summary: string | null
  responsibilities: string | null
  requirements: string | null
  benefits: string | null
  image: string | null
  image_alt: string | null
  closing_date: string | null
  notify_email: string | null
  status: string
  published_at: string | null
  changed_at: string
  applications?: number
  new_applications?: number
}

const lines = (v: string | null): string[] =>
  (v ?? "")
    .split("\n")
    .map((l) => l.replace(/^\s*(?:[-*•·–]|\d+[.)])\s+/, "").trim())
    .filter(Boolean)
const isOpen = (r: JobRow) => r.status === "active" && Boolean(r.published_at) && (!r.closing_date || r.closing_date >= uaeToday())

/** Field by field on purpose: a new column stays private until it is added here. */
const common = (r: JobRow) => ({
  id: r.id,
  slug: r.slug,
  title: r.title,
  department: r.department,
  employmentType: r.employment_type,
  atWorkshop: Boolean(r.at_workshop),
  city: r.city,
  emirate: r.emirate,
  openings: r.openings,
  salaryMin: r.salary_min,
  salaryMax: r.salary_max,
  experienceYears: r.experience_years,
  summary: r.summary,
  responsibilities: lines(r.responsibilities),
  requirements: lines(r.requirements),
  benefits: lines(r.benefits),
  image: r.image,
  imageAlt: r.image_alt,
  closingDate: r.closing_date,
  updatedAt: r.changed_at,
  open: isOpen(r),
})
const toPublic = (r: JobRow): PublicJob => ({
  ...common(r),
  publishedAt: r.published_at as string,
  status: r.status === "active" ? "active" : "closed",
})

/** Open jobs, newest first. */
export async function listOpenJobs(): Promise<PublicJob[]> {
  await ensureJobTables()
  const rows = await query<JobRow[]>("SELECT * FROM jobs WHERE status = 'active' AND published_at IS NOT NULL ORDER BY published_at DESC")
  return rows.filter(isOpen).map(toPublic)
}

/** A job that is or was on the website. Drafts and unknown addresses: null. */
export async function getPublicJob(slug: string): Promise<PublicJob | null> {
  await ensureJobTables()
  const [r] = await query<JobRow[]>("SELECT * FROM jobs WHERE slug = ? AND status IN ('active', 'closed') AND published_at IS NOT NULL LIMIT 1", [slug])
  return r ? toPublic(r) : null
}

export async function listAllJobs(): Promise<AdminJob[]> {
  await ensureJobTables()
  const rows = await query<JobRow[]>(
    `SELECT j.*,
       (SELECT COUNT(*) FROM job_applications a WHERE a.job_id = j.id) AS applications,
       (SELECT COUNT(*) FROM job_applications a WHERE a.job_id = j.id AND a.status = 'new') AS new_applications
     FROM jobs j ORDER BY j.created_at DESC`
  )
  return rows.map((r) => ({
    ...common(r),
    status: JOB_STATUSES.find((s) => s === r.status) ?? "draft",
    publishedAt: r.published_at,
    notifyEmail: r.notify_email,
    applications: Number(r.applications ?? 0),
    newApplications: Number(r.new_applications ?? 0),
  }))
}

export type SaveResult = { ok: true; id: string; slug: string } | { ok: false; error: string }

async function freeSlug(base: string, id: string): Promise<string> {
  for (let n = 1; n < 100; n++) {
    const slug = n === 1 ? base : `${base}-${n}`
    const rows = await query<RowDataPacket[]>("SELECT id FROM jobs WHERE slug = ? AND id <> ? LIMIT 1", [slug, id])
    if (!rows.length) return slug
  }
  return `${base}-${randomUUID().slice(0, 8)}`
}

export async function saveJob(body: Record<string, unknown>, id?: string): Promise<SaveResult | null> {
  await ensureJobTables()
  const fail = (error: string): SaveResult => ({ ok: false, error })
  const [current] = id ? await query<JobRow[]>("SELECT * FROM jobs WHERE id = ?", [id]) : []
  if (id && !current) return null

  const list = (v: unknown) => text(Array.isArray(v) ? v.join("\n") : v, 5000)
  const title = line(body.title, 120)
  const status = JOB_STATUSES.find((s) => s === body.status) ?? "draft"
  const atWorkshop = body.atWorkshop !== false
  const city = atWorkshop ? "Sharjah" : line(body.city, 80)
  const emirate = atWorkshop ? "Sharjah" : EMIRATES.find((e) => e === body.emirate)
  if (!title) return fail("Enter the job title")
  if (!city || !emirate) return fail("Choose where the job is: city and emirate")
  const summary = text(body.summary, 3000)
  const responsibilities = list(body.responsibilities)
  const requirements = list(body.requirements)
  let salaryMin = int(body.salaryMin, 1, 1_000_000)
  let salaryMax = int(body.salaryMax, 1, 1_000_000)
  if (salaryMin && salaryMax && salaryMin > salaryMax) return fail("The lowest salary is higher than the highest one")
  if (salaryMax && !salaryMin) salaryMin = salaryMax
  if (salaryMin && !salaryMax) salaryMax = salaryMin
  const closingDate = line(body.closingDate, 10)
  if (closingDate && (!/^\d{4}-\d{2}-\d{2}$/.test(closingDate) || Number.isNaN(Date.parse(`${closingDate}T00:00:00Z`)))) return fail("The closing date is not a valid date")
  const notifyEmail = line(body.notifyEmail, 200)
  if (notifyEmail && !isEmail(notifyEmail)) return fail("The email for applications is not a valid address")
  const image = line(body.image, 500)
  if (image && !/^(\/uploads\/|https:\/\/)/i.test(image)) return fail("The cover photo must be an uploaded file or start with https://")
  if (status === "active") {
    // Google refuses job posts without a full description, and applicants need one too.
    if (!summary) return fail("Write a short summary before publishing")
    if (!responsibilities) return fail("Add what the person will do before publishing")
    if (!requirements) return fail("Add what you are looking for before publishing")
    if (closingDate && closingDate < uaeToday()) return fail("The closing date has passed. Choose a later date, or leave it empty")
  }

  const now = new Date().toISOString()
  const jobId = id ?? randomUUID()
  // The address and the posting date are fixed the first time the job is published.
  const publishedAt = current?.published_at ?? (status === "active" ? now : null)
  const slug = current?.published_at ? current.slug : await freeSlug(jobSlug(title, city), jobId)
  const values = [
    slug, title, line(body.department, 80), EMPLOYMENT_TYPES.find((t) => t === body.employmentType) ?? "FULL_TIME", atWorkshop ? 1 : 0, city, emirate,
    int(body.openings, 1, 500), salaryMin, salaryMax, int(body.experienceYears, 0, 40), summary, responsibilities, requirements, list(body.benefits),
    image, image ? line(body.imageAlt, 300) : null, closingDate, notifyEmail, status, publishedAt, now,
  ]
  if (id) {
    await query(
      `UPDATE jobs SET slug=?, title=?, department=?, employment_type=?, at_workshop=?, city=?, emirate=?, openings=?, salary_min=?, salary_max=?,
       experience_years=?, summary=?, responsibilities=?, requirements=?, benefits=?, image=?, image_alt=?, closing_date=?, notify_email=?, status=?,
       published_at=?, changed_at=? WHERE id=?`,
      [...values, id]
    )
  } else {
    await query(
      `INSERT INTO jobs (slug, title, department, employment_type, at_workshop, city, emirate, openings, salary_min, salary_max, experience_years,
       summary, responsibilities, requirements, benefits, image, image_alt, closing_date, notify_email, status, published_at, changed_at, id, created_at)
       VALUES (${Array(24).fill("?").join(", ")})`,
      [...values, jobId, now]
    )
  }
  return { ok: true, id: jobId, slug }
}

/** Deletes the job. Its applications stay (they keep the job title) until deleted themselves. */
export async function deleteJob(id: string): Promise<void> {
  await ensureJobTables()
  await query("DELETE FROM jobs WHERE id = ?", [id])
}

// ---------- applications ----------

export const APPLICATION_STATUSES = ["new", "shortlisted", "contacted", "hired", "rejected"] as const
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number]

export interface Application {
  id: string
  jobId: string | null
  /** The job applied for, or the kind of work typed into the general form. */
  jobTitle: string | null
  name: string
  phone: string
  email: string | null
  message: string | null
  cvName: string
  cvType: string
  cvSize: number
  status: ApplicationStatus
  mailStatus: "pending" | "sent" | "failed"
  mailTo: string | null
  mailError: string | null
  createdAt: string
}

interface ApplicationRow extends RowDataPacket {
  id: string
  job_id: string | null
  job_title: string | null
  name: string
  phone: string
  email: string | null
  message: string | null
  cv_name: string
  cv_type: string
  cv_size: number
  status: string
  mail_status: string
  mail_to: string | null
  mail_error: string | null
  created_at: string
}

const toApplication = (r: ApplicationRow): Application => ({
  id: r.id,
  jobId: r.job_id,
  jobTitle: r.job_title,
  name: r.name,
  phone: r.phone,
  email: r.email,
  message: r.message,
  cvName: r.cv_name,
  cvType: r.cv_type,
  cvSize: r.cv_size,
  status: APPLICATION_STATUSES.find((s) => s === r.status) ?? "new",
  mailStatus: r.mail_status === "sent" || r.mail_status === "failed" ? r.mail_status : "pending",
  mailTo: r.mail_to,
  mailError: r.mail_error,
  createdAt: r.created_at,
})

/** Stops a script from filling the database: far above what a real vacancy brings in a day. */
export const MAX_APPLICATIONS_PER_DAY = 250
export async function tooManyToday(): Promise<boolean> {
  await ensureJobTables()
  const since = new Date(Date.now() - 86400_000).toISOString()
  const [r] = await query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM job_applications WHERE created_at > ?", [since])
  return Number(r?.n ?? 0) >= MAX_APPLICATIONS_PER_DAY
}

export interface Applicant {
  name: string
  phone: string
  email: string | null
  message: string | null
  wantedJob: string | null
}

/** Checks what the applicant typed. The messages are shown on the website. */
export function cleanApplicant(f: { name: unknown; phone: unknown; email: unknown; message: unknown; wantedJob: unknown }): { ok: true; applicant: Applicant } | { ok: false; error: string; field: string } {
  const name = line(f.name, 120)
  if (!name || name.length < 2) return { ok: false, field: "name", error: "Please enter your full name" }
  const rawPhone = line(f.phone, 40) ?? ""
  const phone = rawPhone.replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "")
  const digits = phone.replace(/\D/g, "").length
  if (digits < 7 || digits > 15) return { ok: false, field: "phone", error: "Please enter a phone number we can call or WhatsApp" }
  const email = line(f.email, 200)
  if (email && !isEmail(email)) return { ok: false, field: "email", error: "This email address does not look right" }
  return { ok: true, applicant: { name, phone, email, message: text(f.message, 2000), wantedJob: line(f.wantedJob, 120) } }
}

const CV_PART = 512 * 1024

export async function saveApplication(
  applicant: Applicant,
  job: { id: string; title: string } | null,
  cv: { name: string; mime: string; data: Buffer }
): Promise<Application> {
  await ensureJobTables()
  const row: Application = {
    id: randomUUID(),
    jobId: job?.id ?? null,
    jobTitle: job?.title ?? applicant.wantedJob,
    name: applicant.name,
    phone: applicant.phone,
    email: applicant.email,
    message: applicant.message,
    cvName: cv.name,
    cvType: cv.mime,
    cvSize: cv.data.length,
    status: "new",
    mailStatus: "pending",
    mailTo: null,
    mailError: null,
    createdAt: new Date().toISOString(),
  }
  await transaction(async (conn) => {
    await conn.execute(
      `INSERT INTO job_applications (id, job_id, job_title, name, phone, email, message, cv_name, cv_type, cv_size, status, mail_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', 'pending', ?)`,
      [row.id, row.jobId, row.jobTitle, row.name, row.phone, row.email, row.message, row.cvName, row.cvType, row.cvSize, row.createdAt]
    )
    for (let part = 0; part * CV_PART < cv.data.length; part++) {
      await conn.execute("INSERT INTO job_application_cv (application_id, part, data) VALUES (?, ?, ?)", [
        row.id,
        part,
        cv.data.subarray(part * CV_PART, (part + 1) * CV_PART),
      ])
    }
  })
  return row
}

export async function listApplications(): Promise<{ applications: Application[]; storedBytes: number }> {
  await ensureJobTables()
  const rows = await query<ApplicationRow[]>("SELECT * FROM job_applications ORDER BY created_at DESC LIMIT 2000")
  const [sum] = await query<RowDataPacket[]>("SELECT COALESCE(SUM(cv_size), 0) AS n FROM job_applications")
  return { applications: rows.map(toApplication), storedBytes: Number(sum?.n ?? 0) }
}

export async function getApplication(id: string): Promise<Application | null> {
  await ensureJobTables()
  const [r] = await query<ApplicationRow[]>("SELECT * FROM job_applications WHERE id = ?", [id])
  return r ? toApplication(r) : null
}

/** The CV file, or null when it is missing or incomplete. */
export async function readCv(a: Pick<Application, "id" | "cvSize">): Promise<Buffer | null> {
  const parts = await query<(RowDataPacket & { data: Buffer })[]>("SELECT data FROM job_application_cv WHERE application_id = ? ORDER BY part", [a.id])
  const file = Buffer.concat(parts.map((p) => p.data))
  return file.length > 0 && file.length === a.cvSize ? file : null
}

export async function setApplicationStatus(id: string, status: unknown): Promise<"saved" | "invalid" | "missing"> {
  await ensureJobTables()
  const s = APPLICATION_STATUSES.find((x) => x === status)
  if (!s) return "invalid"
  if (!(await getApplication(id))) return "missing"
  await query("UPDATE job_applications SET status = ? WHERE id = ?", [s, id])
  return "saved"
}

export async function setMailResult(id: string, status: "sent" | "failed", to: string | null, error: string | null): Promise<void> {
  await query("UPDATE job_applications SET mail_status = ?, mail_to = ?, mail_error = ? WHERE id = ?", [status, to, error?.slice(0, 300) ?? null, id])
}

/** Deletes the application and the CV for good. */
export async function deleteApplication(id: string): Promise<boolean> {
  await ensureJobTables()
  return transaction(async (conn) => {
    await conn.execute("DELETE FROM job_application_cv WHERE application_id = ?", [id])
    const [r] = await conn.execute<ResultSetHeader>("DELETE FROM job_applications WHERE id = ?", [id])
    return r.affectedRows > 0
  })
}

// ---------- settings ----------

const EMAIL_SETTING = "jobs_notify_email"

/** The address applications go to when a job has none of its own. Empty when not set. */
/** Used until another address is saved in Admin -> Jobs -> Email. The website shows the same one to applicants. */
const HR_EMAIL = "hr@alsubaiha.ae"

export async function defaultNotifyEmail(): Promise<string> {
  const [r] = await query<RowDataPacket[]>("SELECT setting_value FROM store_settings WHERE setting_key = ? LIMIT 1", [EMAIL_SETTING])
  let v: unknown = r?.setting_value
  // Stored as JSON text; mysql2 hands it over parsed or as text depending on the column type.
  if (typeof v === "string" && v.startsWith('"')) {
    try {
      v = JSON.parse(v)
    } catch {
      v = ""
    }
  }
  return typeof v === "string" && isEmail(v) ? v : HR_EMAIL
}

export async function saveDefaultNotifyEmail(input: unknown): Promise<{ ok: boolean; error?: string }> {
  const email = line(input, 200) ?? ""
  if (email && !isEmail(email)) return { ok: false, error: "This is not a valid email address" }
  await query(
    `INSERT INTO store_settings (id, setting_key, setting_value, updated_at)
     VALUES (UUID(), ?, ?, NOW())
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = NOW()`,
    [EMAIL_SETTING, JSON.stringify(email)]
  )
  return { ok: true }
}
