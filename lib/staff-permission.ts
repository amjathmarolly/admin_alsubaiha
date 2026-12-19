/**
 * Server-side permission check for staff routes that hold personal data (job applications and CVs)
 * or that decide who may see what (roles). Read from the database on every request, so a changed
 * role counts at once; the permissions kept in the browser are for showing the right menu only.
 */
import { NextResponse } from "next/server"
import type { RowDataPacket } from "mysql2"
import { query } from "@/lib/db/config"
import { staffUserId } from "@/lib/integration-token"
import type { Permission } from "@/lib/auth-context"

export async function staffHasPermission(permission: Permission): Promise<"yes" | "no" | "signed-out"> {
  const userId = await staffUserId()
  if (!userId) return "signed-out"
  const rows = await query<RowDataPacket[]>(
    `SELECT 1 FROM users u JOIN role_permissions rp ON rp.role_id = u.role_id
     WHERE u.id = ? AND u.status = 'active' AND rp.permission = ? LIMIT 1`,
    [userId, permission]
  )
  return rows.length > 0 ? "yes" : "no"
}

/** null when allowed, otherwise the answer to send back. */
export async function requirePermission(permission: Permission): Promise<NextResponse | null> {
  try {
    const allowed = await staffHasPermission(permission)
    if (allowed === "yes") return null
    if (allowed === "signed-out") return NextResponse.json({ error: "Please sign in again" }, { status: 401 })
    return NextResponse.json({ error: "Your role is not allowed to do this. Ask the administrator." }, { status: 403 })
  } catch (error) {
    console.error("[permission] check failed:", (error as Error).message)
    return NextResponse.json({ error: "Could not check your access. Please try again." }, { status: 500 })
  }
}
