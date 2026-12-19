"use client"

/** Write or edit one job. The status buttons at the bottom say exactly what happens. */
import { useEffect, useState } from "react"
import { ImageField } from "@/components/content/list-editor"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Loader2 } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { call, EMIRATE_OPTIONS, TYPE_LABELS, type AdminJob } from "./types"

const BLANK = {
  title: "",
  department: "",
  employmentType: "FULL_TIME",
  place: "workshop",
  city: "",
  emirate: "",
  openings: "",
  salaryMin: "",
  salaryMax: "",
  experienceYears: "any",
  summary: "",
  responsibilities: "",
  requirements: "",
  benefits: "",
  image: "",
  imageAlt: "",
  closingDate: "",
  notifyEmail: "",
}
type Form = typeof BLANK

const EXPERIENCE: [string, string][] = [
  ["any", "Not mentioned"],
  ["0", "No experience needed"],
  ...[1, 2, 3, 4, 5, 7, 10].map((n): [string, string] => [String(n), `At least ${n} year${n > 1 ? "s" : ""}`]),
]

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v))
const toForm = (j: AdminJob): Form => ({
  title: j.title,
  department: str(j.department),
  employmentType: j.employmentType,
  place: j.atWorkshop ? "workshop" : "other",
  city: j.atWorkshop ? "" : j.city,
  emirate: j.atWorkshop ? "" : j.emirate,
  openings: str(j.openings),
  salaryMin: str(j.salaryMin),
  salaryMax: str(j.salaryMax),
  experienceYears: j.experienceYears === null ? "any" : String(j.experienceYears),
  summary: str(j.summary),
  responsibilities: j.responsibilities.join("\n"),
  requirements: j.requirements.join("\n"),
  benefits: j.benefits.join("\n"),
  image: str(j.image),
  imageAlt: str(j.imageAlt),
  closingDate: str(j.closingDate),
  notifyEmail: str(j.notifyEmail),
})

export interface Editing {
  /** Empty for a new job. */
  id: string
  /** Starting values: the job itself, or the one being copied. */
  from: AdminJob | null
  status: AdminJob["status"]
}

function Field({ label, htmlFor, hint, required, wide, children }: { label: string; htmlFor?: string; hint?: string; required?: boolean; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={`space-y-1.5 ${wide ? "sm:col-span-2" : ""}`}>
      <Label htmlFor={htmlFor}>
        {label}
        {required && <span className="text-destructive"> *</span>}
      </Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

export function JobDialog({ editing, defaultEmail, onClose, onSaved }: { editing: Editing | null; defaultEmail: string; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast()
  const [form, setForm] = useState<Form>(BLANK)
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!editing) return
    const start = editing.from ? toForm(editing.from) : BLANK
    // A copy is a new job: it needs its own closing date.
    setForm(editing.id ? start : { ...start, closingDate: "" })
    setError("")
  }, [editing])

  const set = (key: keyof Form) => (v: string) => setForm((f) => ({ ...f, [key]: v }))
  const bind = (key: keyof Form) => ({
    id: `job-${key}`,
    value: form[key],
    onChange: (e: { target: { value: string } }) => set(key)(e.target.value),
    className: "bg-secondary",
  })

  const save = async (status: AdminJob["status"]) => {
    if (!editing) return
    setSaving(status)
    setError("")
    try {
      const body = {
        ...form,
        atWorkshop: form.place === "workshop",
        experienceYears: form.experienceYears === "any" ? null : form.experienceYears,
        status,
      }
      const d = await call(editing.id ? `/api/jobs/${editing.id}` : "/api/jobs", editing.id ? "PUT" : "POST", body)
      toast({
        title: status === "active" ? "Job is live" : status === "closed" ? "Job is closed" : "Draft saved",
        description: status === "draft" ? "Only staff can see it." : d.revalidated ? "The website has been refreshed." : "The website shows it within a couple of minutes.",
      })
      onSaved()
      onClose()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(null)
    }
  }

  const status = editing?.status ?? "draft"
  const button = (to: AdminJob["status"], label: string, primary = false) => (
    <Button type="button" variant={primary ? "default" : "outline"} disabled={saving !== null} onClick={() => save(to)}>
      {saving === to && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
      {label}
    </Button>
  )

  return (
    <Dialog open={!!editing} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{editing?.id ? "Edit job" : "Post a job"}</DialogTitle>
          <DialogDescription>Fields with * are needed before the job can go on the website. You can save a draft at any time.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2 sm:grid-cols-2">
          <Field wide required label="Job title" htmlFor="job-title" hint="Only the job name people search for. Leave out the salary, city and company name; the page adds them.">
            <Input {...bind("title")} placeholder="Sofa Upholsterer" />
          </Field>
          <Field wide label="Cover photo" htmlFor="job-image" hint="A wide photo works best (1200 × 675 or larger). Real photos of your workshop or team get the most attention.">
            <ImageField id="job-image" value={form.image} onChange={set("image")} />
          </Field>
          {form.image && (
            <Field wide label="What the photo shows" htmlFor="job-imageAlt" hint="For Google and screen readers.">
              <Input {...bind("imageAlt")} placeholder="Upholsterer stitching a sofa in our Sharjah workshop" />
            </Field>
          )}

          <Field label="Department" htmlFor="job-department">
            <Input {...bind("department")} placeholder="Upholstery" />
          </Field>
          <Field label="Type of job">
            <Select value={form.employmentType} onValueChange={set("employmentType")}>
              <SelectTrigger className="w-full bg-secondary" aria-label="Type of job"><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(TYPE_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
            </Select>
          </Field>

          <Field required wide={form.place === "workshop"} label="Place of work">
            <Select value={form.place} onValueChange={set("place")}>
              <SelectTrigger className="w-full bg-secondary" aria-label="Place of work"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="workshop">Our workshop, Al Sajaa, Sharjah</SelectItem>
                <SelectItem value="other">Another place in the UAE</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {form.place === "other" && (
            <div className="grid grid-cols-2 gap-3">
              <Field required label="City or area" htmlFor="job-city"><Input {...bind("city")} placeholder="Dubai" /></Field>
              <Field required label="Emirate">
                <Select value={form.emirate} onValueChange={set("emirate")}>
                  <SelectTrigger className="w-full bg-secondary" aria-label="Emirate"><SelectValue placeholder="Choose" /></SelectTrigger>
                  <SelectContent>{EMIRATE_OPTIONS.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
            </div>
          )}

          <Field label="Monthly salary from (AED)" htmlFor="job-salaryMin" hint="Optional. Jobs that show the salary usually get more applications.">
            <Input type="number" min={1} {...bind("salaryMin")} />
          </Field>
          <Field label="Monthly salary up to (AED)" htmlFor="job-salaryMax"><Input type="number" min={1} {...bind("salaryMax")} /></Field>
          <Field label="Experience">
            <Select value={form.experienceYears} onValueChange={set("experienceYears")}>
              <SelectTrigger className="w-full bg-secondary" aria-label="Experience"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(EXPERIENCE.some(([v]) => v === form.experienceYears) ? EXPERIENCE : [...EXPERIENCE, [form.experienceYears, `At least ${form.experienceYears} years`] as [string, string]]).map(([v, l]) => (
                  <SelectItem key={v} value={v}>{l}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="How many people do you need?" htmlFor="job-openings"><Input type="number" min={1} {...bind("openings")} /></Field>

          <Field wide required label="Short summary" htmlFor="job-summary" hint="Two or three sentences: the job, who they will work with, what makes it a good job.">
            <Textarea rows={3} {...bind("summary")} />
          </Field>
          <Field wide required label="What the person will do" htmlFor="job-responsibilities" hint="One point per line.">
            <Textarea rows={5} {...bind("responsibilities")} placeholder={"Cut and stitch fabric and leather covers\nFit foam and covers to sofa frames"} />
          </Field>
          <Field wide required label="What you are looking for" htmlFor="job-requirements" hint="One point per line: experience, skills, languages.">
            <Textarea rows={4} {...bind("requirements")} />
          </Field>
          <Field wide label="What you offer" htmlFor="job-benefits" hint="One point per line. Write only what every hired person really gets.">
            <Textarea rows={3} {...bind("benefits")} />
          </Field>

          <Field label="Last day to apply" htmlFor="job-closingDate" hint="After this day the job closes by itself. Leave empty to close it yourself.">
            <Input type="date" {...bind("closingDate")} />
          </Field>
          <Field label="Send applications to" htmlFor="job-notifyEmail" hint={defaultEmail ? `Leave empty to use ${defaultEmail}.` : "Leave empty to use the address in the Email tab."}>
            <Input type="email" {...bind("notifyEmail")} placeholder={defaultEmail} />
          </Field>
        </div>

        {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        <DialogFooter className="gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          {status === "draft" && <>{button("draft", "Save draft")}{button("active", "Publish on the website", true)}</>}
          {status === "active" && <>{button("closed", "Close this job")}{button("active", "Save changes", true)}</>}
          {status === "closed" && <>{button("closed", "Save, keep closed")}{button("active", "Open it again", true)}</>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
