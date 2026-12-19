"use client"

/** Admin -> Jobs: the jobs shown at alsubaiha.ae/careers, the people who applied, and where they are emailed. */
import { useCallback, useEffect, useState } from "react"
import { DashboardLayout } from "@/components/dashboard/dashboard-layout"
import { ApplicationsTab } from "@/components/jobs/applications-tab"
import { EmailTab, type MailSettings } from "@/components/jobs/email-tab"
import { JobDialog, type Editing } from "@/components/jobs/job-dialog"
import { call, day, SITE, TYPE_LABELS, type AdminJob, type Application } from "@/components/jobs/types"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Copy, ExternalLink, Loader2, Pencil, Plus, Trash2 } from "lucide-react"
import { useToast } from "@/hooks/use-toast"

function StatusBadge({ job }: { job: AdminJob }) {
  if (job.status === "draft") return <Badge variant="secondary">Draft</Badge>
  if (job.status === "closed") return <Badge variant="outline">Closed</Badge>
  return job.open ? <Badge className="bg-emerald-600 hover:bg-emerald-600">On the website</Badge> : <Badge variant="outline">Closed on {day(job.closingDate)}</Badge>
}

function JobsPortal() {
  const { toast } = useToast()
  const [tab, setTab] = useState("jobs")
  const [jobs, setJobs] = useState<AdminJob[]>([])
  const [applications, setApplications] = useState<Application[]>([])
  const [storedBytes, setStoredBytes] = useState(0)
  const [mail, setMail] = useState<MailSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [editing, setEditing] = useState<Editing | null>(null)
  const [jobFilter, setJobFilter] = useState("all")

  const load = useCallback(async () => {
    try {
      const [j, a, m] = await Promise.all([
        call<{ jobs: AdminJob[] }>("/api/jobs?all=1"),
        call<{ applications: Application[]; storedBytes: number }>("/api/job-applications"),
        call<MailSettings>("/api/job-applications/settings"),
      ])
      setJobs(j.jobs)
      setApplications(a.applications)
      setStoredBytes(a.storedBytes)
      setMail(m)
      setError("")
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // The email links straight to the applications.
    if (new URLSearchParams(window.location.search).get("tab") === "applications") setTab("applications")
    load()
  }, [load])

  const remove = async (job: AdminJob) => {
    const kept = job.applications ? ` The ${job.applications} application${job.applications > 1 ? "s" : ""} for it will stay in the Applications tab.` : ""
    if (!window.confirm(`Delete "${job.title}"? This can't be undone.${kept}`)) return
    try {
      await call(`/api/jobs/${job.id}`, "DELETE")
      toast({ title: "Job deleted" })
    } catch (e) {
      toast({ title: "Error", description: (e as Error).message, variant: "destructive" })
    }
    load()
  }

  if (loading) return <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin" /></div>
  if (error) {
    return (
      <Card><CardContent className="space-y-4 p-8 text-center text-sm">
        <p role="alert">{error}</p>
        <Button variant="outline" onClick={() => { setLoading(true); load() }}>Try again</Button>
      </CardContent></Card>
    )
  }

  const fresh = applications.filter((a) => a.status === "new").length
  return (
    <>
      <Tabs value={tab} onValueChange={setTab} className="gap-4">
        <TabsList>
          <TabsTrigger value="jobs">Jobs</TabsTrigger>
          <TabsTrigger value="applications">Applications{fresh > 0 && <span className="ml-2 rounded-full bg-amber-500 px-1.5 text-xs font-semibold text-black">{fresh} new</span>}</TabsTrigger>
          <TabsTrigger value="email">Email{mail && !mail.configured && <span className="ml-2 h-2 w-2 rounded-full bg-amber-500" aria-label="needs attention" />}</TabsTrigger>
        </TabsList>

        <TabsContent value="jobs" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <a href={`${SITE}/careers`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
              alsubaiha.ae/careers <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <Button onClick={() => setEditing({ id: "", from: null, status: "draft" })}><Plus className="mr-2 h-4 w-4" /> Post a job</Button>
          </div>
          {jobs.length === 0 ? (
            <Card><CardContent className="p-10 text-center text-sm text-muted-foreground">No jobs yet. Post the first one and it appears on alsubaiha.ae/careers.</CardContent></Card>
          ) : (
            <div className="space-y-2">
              {jobs.map((job) => (
                <Card key={job.id} className="py-0">
                  <CardContent className="flex flex-wrap items-center gap-4 p-4">
                    <div className="h-16 w-28 shrink-0 overflow-hidden rounded-md bg-secondary">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {job.image && <img src={job.image} alt="" className="h-full w-full object-cover" />}
                    </div>
                    <div className="min-w-[200px] flex-1">
                      <div className="flex flex-wrap items-center gap-2"><p className="font-medium">{job.title}</p><StatusBadge job={job} /></div>
                      <p className="text-sm text-muted-foreground">
                        {[`${job.city}${job.city === job.emirate ? "" : `, ${job.emirate}`}`, TYPE_LABELS[job.employmentType], job.open && job.closingDate ? `closes ${day(job.closingDate)}` : ""].filter(Boolean).join(" · ")}
                      </p>
                      <button type="button" onClick={() => { setJobFilter(job.id); setTab("applications") }} className="mt-1 text-sm underline-offset-2 hover:underline">
                        {job.applications} application{job.applications === 1 ? "" : "s"}{job.newApplications > 0 && `, ${job.newApplications} new`}
                      </button>
                    </div>
                    <div className="flex items-center gap-1">
                      {job.publishedAt && (
                        <Button variant="ghost" size="icon" asChild>
                          <a href={`${SITE}/careers/${job.slug}`} target="_blank" rel="noopener noreferrer" aria-label={`See ${job.title} on the website`} title="See on the website"><ExternalLink className="h-4 w-4" /></a>
                        </Button>
                      )}
                      <Button variant="ghost" size="icon" title="Copy as a new job" aria-label={`Copy ${job.title} as a new job`} onClick={() => setEditing({ id: "", from: job, status: "draft" })}><Copy className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="icon" title="Edit" aria-label={`Edit ${job.title}`} onClick={() => setEditing({ id: job.id, from: job, status: job.status })}><Pencil className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="icon" title="Delete" aria-label={`Delete ${job.title}`} onClick={() => remove(job)}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
        <TabsContent value="applications">
          <ApplicationsTab applications={applications} storedBytes={storedBytes} jobs={jobs} jobFilter={jobFilter} setJobFilter={setJobFilter} reload={load} />
        </TabsContent>
        <TabsContent value="email">{mail && <EmailTab settings={mail} onChange={setMail} />}</TabsContent>
      </Tabs>
      <JobDialog editing={editing} defaultEmail={mail?.goesTo ?? ""} onClose={() => setEditing(null)} onSaved={load} />
    </>
  )
}

export default function JobsPage() {
  return (
    <DashboardLayout title="Jobs" description="Post jobs on the website and see who applied." requiredPermission="manage_team">
      <JobsPortal />
    </DashboardLayout>
  )
}
