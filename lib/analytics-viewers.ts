/**
 * People who may open Admin -> Analytics and nothing else (for example a marketing consultant).
 *
 * They are not staff: they have their own table and their own kind of session (scope "analytics"),
 * which proxy.ts lets through to the Analytics report only. They have no password. An administrator
 * adds the email address, and that person signs in with the Google account of the same address.
 * The list is read on every report request, so removing someone counts at once.
 */
import type { RowDataPacket } from "mysql2"
import { query } from "@/lib/db/config"
import { hasStaffSession } from "@/lib/integration-token"
import { readSession } from "@/lib/session"
import type { GoogleIdentity } from "@/lib/google-signin"

export interface ViewerRow extends RowDataPacket {
  id: number
  email: string
  google_sub: string | null
  created_at: Date | string
  last_login: Date | string | null
}

let ready: Promise<unknown> | null = null
function ensureTable(): Promise<unknown> {
  ready ??= query(`CREATE TABLE IF NOT EXISTS analytics_viewers (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      email VARCHAR(190) NOT NULL,
      google_sub VARCHAR(64) NULL,
      created_at DATETIME NOT NULL,
      last_login DATETIME NULL,
      UNIQUE KEY uq_email (email),
      UNIQUE KEY uq_google (google_sub)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`).catch((e) => {
    ready = null
    throw e
  })
  return ready
}

export async function listViewers(): Promise<ViewerRow[]> {
  await ensureTable()
  return query<ViewerRow[]>("SELECT id, email, google_sub, created_at, last_login FROM analytics_viewers ORDER BY email")
}

export async function addViewer(email: string): Promise<void> {
  await ensureTable()
  await query("INSERT IGNORE INTO analytics_viewers (email, created_at) VALUES (?, NOW())", [email])
}

export async function removeViewer(id: number): Promise<void> {
  await ensureTable()
  await query("DELETE FROM analytics_viewers WHERE id = ?", [id])
}

/**
 * The viewer behind a checked Google account, or null. The first sign-in is matched by email address,
 * and only when Google itself runs that address; from then on by Google's own account number.
 */
export async function viewerForGoogle(g: GoogleIdentity): Promise<{ id: number; email: string } | null> {
  await ensureTable()
  let [v] = await query<ViewerRow[]>("SELECT id, email FROM analytics_viewers WHERE google_sub = ?", [g.sub])
  if (!v && g.googleRunsEmail) {
    await query("UPDATE analytics_viewers SET google_sub = ? WHERE email = ? AND google_sub IS NULL", [g.sub, g.email])
    ;[v] = await query<ViewerRow[]>("SELECT id, email FROM analytics_viewers WHERE google_sub = ?", [g.sub])
  }
  if (!v) return null
  await query("UPDATE analytics_viewers SET last_login = NOW() WHERE id = ?", [v.id])
  return { id: v.id, email: v.email }
}

const PREFIX = "analytics:"
export const viewerUserId = (id: number) => `${PREFIX}${id}`

/** The signed-in viewer, if this is a viewer session and they are still on the list. */
export async function currentViewer(): Promise<{ id: number; email: string } | null> {
  const s = await readSession()
  if (s?.scope !== "analytics" || !s.userId.startsWith(PREFIX)) return null
  await ensureTable()
  const [v] = await query<ViewerRow[]>("SELECT id, email FROM analytics_viewers WHERE id = ?", [Number(s.userId.slice(PREFIX.length))])
  return v ? { id: v.id, email: v.email } : null
}

/** Staff as before, or someone on the Analytics list. */
export async function maySeeAnalytics(): Promise<boolean> {
  return (await hasStaffSession()) || (await currentViewer()) !== null
}

/** What the browser needs to show the admin with only Analytics in the menu. */
export const viewerProfile = (v: { id: number; email: string }) => ({
  user: { id: viewerUserId(v.id), email: v.email, name: v.email.split("@")[0], avatar: null, role: "Analytics only", roleId: null },
  permissions: ["view_analytics"],
  mustChangePassword: false,
})
