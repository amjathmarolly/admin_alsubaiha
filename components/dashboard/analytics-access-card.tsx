"use client"

/** Admin -> Analytics: who can see this page and nothing else. Shown to administrators only. */
import { useEffect, useState } from "react"
import { Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"

type Viewer = { id: number; email: string; signedIn: boolean }

export function AnalyticsAccessCard() {
  const [viewers, setViewers] = useState<Viewer[]>([])
  const [email, setEmail] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const call = async (url: string, init?: RequestInit) => {
    setBusy(true)
    setError("")
    try {
      const r = await fetch(url, { credentials: "include", cache: "no-store", ...init })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || "Something went wrong. Please try again.")
      setViewers(d.viewers)
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    void call("/api/analytics-viewers")
  }, [])

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    const ok = await call("/api/analytics-viewers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    })
    if (ok) setEmail("")
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>People who can see only this page</CardTitle>
        <CardDescription>
          They open the admin, press the Google sign-in button and use the Google account with this email. They can&apos;t open customers, orders or anything else.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={add} className="flex max-w-lg gap-2">
          <Input type="email" required maxLength={190} placeholder="name@gmail.com" aria-label="Email address" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" disabled={busy}>
            Give access
          </Button>
        </form>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {viewers.length > 0 && (
          <ul className="max-w-lg divide-y rounded-md border">
            {viewers.map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="min-w-0 break-all text-sm">
                  {v.email}
                  <span className="block text-xs text-muted-foreground">{v.signedIn ? "Has signed in" : "Hasn't signed in yet"}</span>
                </span>
                <Button variant="ghost" size="icon" disabled={busy} aria-label={`Remove ${v.email}`} onClick={() => void call(`/api/analytics-viewers?id=${v.id}`, { method: "DELETE" })}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
