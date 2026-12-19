// Shapes the Jobs page gets from /api/jobs?all=1 and /api/job-applications (see lib/jobs.ts).
import type { AdminJob, Application, ApplicationStatus } from "@/lib/jobs"
export type { AdminJob, Application, ApplicationStatus }

export const TYPE_LABELS: Record<string, string> = {
  FULL_TIME: "Full-time",
  PART_TIME: "Part-time",
  CONTRACTOR: "Contract",
  TEMPORARY: "Temporary",
  INTERN: "Internship",
}
export const EMIRATE_OPTIONS = ["Abu Dhabi", "Dubai", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah"]
export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  new: "New",
  shortlisted: "Shortlisted",
  contacted: "Contacted",
  hired: "Hired",
  rejected: "Not suitable",
}
export const SITE = "https://alsubaiha.ae"

export const day = (iso: string | null) =>
  iso
    ? new Date(iso.length === 10 ? `${iso}T12:00:00+04:00` : iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dubai" })
    : ""
export const dayTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" })

export async function call<T = any>(url: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    cache: "no-store",
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error || "Something went wrong. Please try again.")
  return d as T
}
