"use client"

/** Everyone who applied: contact, CV download, progress and whether the email went out. */
import { useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Download, Loader2, Mail, MailCheck, MailWarning, MessageCircle, Phone, Search, Trash2 } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { call, dayTime, STATUS_LABELS, type AdminJob, type Application, type ApplicationStatus } from "./types"

const DOT: Record<ApplicationStatus, string> = {
  new: "bg-amber-500",
  shortlisted: "bg-blue-500",
  contacted: "bg-violet-500",
  hired: "bg-emerald-600",
  rejected: "bg-muted-foreground/50",
}
const waDigits = (phone: string) => {
  const d = phone.replace(/\D/g, "").replace(/^00/, "")
  return /^05\d{8}$/.test(d) ? `971${d.slice(1)}` : /^5\d{8}$/.test(d) ? `971${d}` : d
}

export function ApplicationsTab({ applications, storedBytes, jobs, jobFilter, setJobFilter, reload }: {
  applications: Application[]
  storedBytes: number
  jobs: AdminJob[]
  jobFilter: string
  setJobFilter: (v: string) => void
  reload: () => void
}) {
  const { toast } = useToast()
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("all")
  const [busy, setBusy] = useState<string | null>(null)

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return applications.filter(
      (a) =>
        (jobFilter === "all" || (jobFilter === "general" ? !a.jobId : a.jobId === jobFilter)) &&
        (status === "all" || a.status === status) &&
        (!q || `${a.name} ${a.phone} ${a.email ?? ""} ${a.jobTitle ?? ""} ${a.message ?? ""}`.toLowerCase().includes(q))
    )
  }, [applications, search, status, jobFilter])

  const run = async (id: string, work: () => Promise<string | void>) => {
    setBusy(id)
    try {
      const done = await work()
      if (done) toast({ title: done })
    } catch (e) {
      toast({ title: "Error", description: (e as Error).message, variant: "destructive" })
    } finally {
      setBusy(null)
      reload()
    }
  }

  const download = (a: Application) =>
    run(a.id, async () => {
      const res = await fetch(`/api/job-applications/${a.id}/cv`, { cache: "no-store" })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "The CV could not be downloaded")
      const url = URL.createObjectURL(await res.blob())
      const link = document.createElement("a")
      link.href = url
      link.download = a.cvName
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    })
  const remove = (a: Application) => {
    if (!window.confirm(`Delete ${a.name}'s application and CV? This can't be undone.`)) return
    run(a.id, async () => { await call(`/api/job-applications/${a.id}`, "DELETE"); return "Application deleted" })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, phone or job" aria-label="Search applications" className="bg-secondary pl-9" />
        </div>
        <Select value={jobFilter} onValueChange={setJobFilter}>
          <SelectTrigger className="w-56 bg-secondary" aria-label="Job"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All jobs</SelectItem>
            {jobs.map((j) => <SelectItem key={j.id} value={j.id}>{j.title}</SelectItem>)}
            <SelectItem value="general">General CVs</SelectItem>
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-40 bg-secondary" aria-label="Progress"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any progress</SelectItem>
            {Object.entries(STATUS_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {shown.length === 0 ? (
        <Card><CardContent className="p-10 text-center text-sm text-muted-foreground">
          {applications.length ? "No application matches these filters." : "No applications yet. They appear here as soon as someone applies on the website."}
        </CardContent></Card>
      ) : (
        <div className="space-y-2">
          {shown.map((a) => (
            <Card key={a.id} className="py-0">
              <CardContent className="flex flex-wrap items-start gap-x-6 gap-y-3 p-4">
                <div className="min-w-[240px] flex-1">
                  <p className="flex items-center gap-2 font-medium"><span className={`h-2 w-2 shrink-0 rounded-full ${DOT[a.status]}`} />{a.name}</p>
                  <p className="text-sm text-muted-foreground">{a.jobId ? a.jobTitle : `General CV${a.jobTitle ? `: ${a.jobTitle}` : ""}`} · {dayTime(a.createdAt)}</p>
                  <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    <a href={`tel:${a.phone}`} className="inline-flex items-center gap-1.5 hover:underline"><Phone className="h-3.5 w-3.5" />{a.phone}</a>
                    <a href={`https://wa.me/${waDigits(a.phone)}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-emerald-700 hover:underline dark:text-emerald-400"><MessageCircle className="h-3.5 w-3.5" />WhatsApp</a>
                    {a.email && <a href={`mailto:${a.email}`} className="inline-flex items-center gap-1.5 hover:underline"><Mail className="h-3.5 w-3.5" />{a.email}</a>}
                  </p>
                  {a.message && <p className="mt-2 max-w-prose whitespace-pre-line text-sm">{a.message}</p>}
                  <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {a.mailStatus === "sent" ? <><MailCheck className="h-3.5 w-3.5" />Emailed to {a.mailTo}</> : (
                      <>
                        <MailWarning className="h-3.5 w-3.5 text-amber-600" />
                        <span>{a.mailStatus === "failed" ? `Email not sent: ${a.mailError}` : "Email not sent yet"}</span>
                        <button type="button" disabled={busy === a.id} className="underline underline-offset-2 hover:text-foreground"
                          onClick={() => run(a.id, async () => { const d = await call(`/api/job-applications/${a.id}/resend`, "POST"); return `Emailed to ${d.to}` })}>
                          Send again
                        </button>
                      </>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={a.status} onValueChange={(v) => run(a.id, () => call(`/api/job-applications/${a.id}`, "PUT", { status: v }).then(() => undefined))}>
                    <SelectTrigger className="w-36" aria-label={`Progress of ${a.name}`}><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(STATUS_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
                  </Select>
                  <Button variant="outline" onClick={() => download(a)} disabled={busy === a.id}>
                    {busy === a.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                    CV <span className="ml-1 text-xs text-muted-foreground">{a.cvName.split(".").pop()?.toUpperCase()}</span>
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => remove(a)} disabled={busy === a.id} aria-label={`Delete ${a.name}'s application`}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {storedBytes > 0 && (
        <p className="text-xs text-muted-foreground">CVs take up {(storedBytes / 1024 / 1024).toFixed(1)} MB. They are private: only staff who may manage the team can open them. Delete the ones you no longer need.</p>
      )}
    </div>
  )
}
