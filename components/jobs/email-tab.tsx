"use client"

/** Where applications are emailed, with a test button. */
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Loader2, MailCheck, MailWarning } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { call } from "./types"

export interface MailSettings { email: string; configured: boolean; sendsFrom: string | null; goesTo: string }

export function EmailTab({ settings, onChange }: { settings: MailSettings; onChange: (s: MailSettings) => void }) {
  const { toast } = useToast()
  const [email, setEmail] = useState(settings.email)
  const [busy, setBusy] = useState<"save" | "test" | null>(null)
  useEffect(() => setEmail(settings.email), [settings.email])

  const run = async (kind: "save" | "test") => {
    setBusy(kind)
    try {
      if (kind === "save") {
        onChange(await call<MailSettings>("/api/job-applications/settings", "PUT", { email }))
        toast({ title: "Saved" })
      } else {
        const d = await call("/api/job-applications/settings", "POST")
        toast({ title: "Test email sent", description: `Check the inbox of ${d.to}, and its spam folder.` })
      }
    } catch (e) {
      toast({ title: "Error", description: (e as Error).message, variant: "destructive" })
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card className="max-w-2xl">
      <CardContent className="space-y-5 p-6">
        {settings.configured ? (
          <p className="flex items-start gap-2 text-sm"><MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />Email is set up. Messages are sent from {settings.sendsFrom}.</p>
        ) : (
          <div className="flex items-start gap-2 rounded-md bg-amber-500/10 p-3 text-sm">
            <MailWarning className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <p>
              Email is not set up on the server yet, so no emails go out. Applications are still saved in the Applications tab.
              To switch email on, add EMAIL_USER and EMAIL_PASSWORD to the admin website in Hostinger (Environment variables), then redeploy.
              For Gmail, the password must be an app password. For a Hostinger mailbox, also add EMAIL_HOST = smtp.hostinger.com.
            </p>
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="jobs-email">Send applications to</Label>
          <div className="flex flex-wrap gap-2">
            <Input id="jobs-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="hr@alsubaiha.ae" className="min-w-[240px] flex-1 bg-secondary" />
            <Button onClick={() => run("save")} disabled={busy !== null || email === settings.email}>{busy === "save" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save</Button>
          </div>
          <p className="text-xs text-muted-foreground">Used for every job that has no address of its own, and for general CVs. The CV comes attached.</p>
        </div>
        <Button variant="outline" onClick={() => run("test")} disabled={busy !== null || !settings.configured}>
          {busy === "test" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Send a test email
        </Button>
      </CardContent>
    </Card>
  )
}
