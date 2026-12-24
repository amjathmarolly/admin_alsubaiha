"use client"

/**
 * Admin -> Analytics: website visitors, WhatsApp / phone / email taps, which pages and buttons
 * they came from, where visitors arrived from, and each visit step by step.
 * Numbers come from our own counter (lib/site-analytics.ts), counted from the day it went live.
 */
import { Fragment, useCallback, useEffect, useMemo, useState } from "react"
import { DashboardLayout } from "@/components/dashboard/dashboard-layout"
import { useAuth } from "@/lib/auth-context"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { AnalyticsAccessCard } from "@/components/dashboard/analytics-access-card"
import { ExportDialog } from "@/components/dashboard/export-dialog"
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts"
import { Users, Eye, MessageCircle, Phone, Mail, Percent, RefreshCw, ChevronDown, ChevronRight, Smartphone, Monitor, Tablet } from "lucide-react"

type Report = {
  range: { from: string; to: string }
  totals: { visitors: number; sessions: number; pageviews: number; whatsapp: number; phone: number; email: number; enquiryRate: number }
  daily: { day: string; visitors: number; pageviews: number; whatsapp: number; phone: number; email: number }[]
  pages: { path: string; pageType: string | null; views: number; visitors: number; avgSeconds: number | null; whatsapp: number; phone: number; email: number }[]
  buttons: { type: string; source: string; clicks: number }[]
  channels: { channel: string; visitors: number; sessions: number; pageviews: number; whatsapp: number; phone: number; email: number }[]
  campaigns: { source: string; campaign: string; visitors: number; whatsapp: number; phone: number; email: number }[]
  devices: { device: string; visitors: number; whatsapp: number; phone: number; email: number }[]
  visits: {
    session: string; visitor: string; visitNumber: number; started: string; minutes: number; channel: string; campaign: string | null
    device: string; landing: string | null; pages: number; whatsapp: number; phone: number; email: number
  }[]
  recent: { at: string; type: string; path: string; source: string | null; item: string | null; channel: string; device: string }[]
}
type Step = { at: string; type: string; path: string; source: string | null; item: string | null; seconds: number | null }

const PERIODS = [
  { value: "1", label: "Today" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "365", label: "Last 12 months" },
]

const nf = new Intl.NumberFormat("en-US")
const fmt = (n: number) => nf.format(n)
const enquiries = (r: { whatsapp: number; phone: number; email: number }) => r.whatsapp + r.phone + r.email
const duration = (s: number | null) => (s == null ? "–" : s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`)
/** "whatsapp_float" -> "Whatsapp float" */
const nice = (s: string | null) => (s ? (s.charAt(0).toUpperCase() + s.slice(1)).replace(/[_-]+/g, " ") : "–")
const SITE = "https://alsubaiha.ae"

const DeviceIcon = ({ device }: { device: string }) =>
  device === "mobile" ? <Smartphone className="h-3.5 w-3.5" /> : device === "tablet" ? <Tablet className="h-3.5 w-3.5" /> : <Monitor className="h-3.5 w-3.5" />

function TypeBadge({ type }: { type: string }) {
  if (type === "whatsapp") return <Badge className="bg-emerald-600 hover:bg-emerald-600">WhatsApp</Badge>
  if (type === "phone") return <Badge className="bg-blue-600 hover:bg-blue-600">Phone</Badge>
  if (type === "email") return <Badge className="bg-amber-600 hover:bg-amber-600">Email</Badge>
  if (type === "leave") return <Badge variant="outline">Left page</Badge>
  return <Badge variant="secondary">Page view</Badge>
}

function Stat({ icon: Icon, label, value, hint, tone }: { icon: any; label: string; value: string; hint?: string; tone: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-center gap-2">
          <div className={`rounded-lg p-2 ${tone}`}>
            <Icon className="h-4 w-4" />
          </div>
          <p className="text-sm text-muted-foreground">{label}</p>
        </div>
        <p className="mt-2 text-2xl font-bold">{value}</p>
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  )
}

function Empty({ text = "Nothing recorded in this period yet." }: { text?: string }) {
  return <p className="py-8 text-center text-sm text-muted-foreground">{text}</p>
}

function VisitSteps({ session }: { session: string }) {
  const [steps, setSteps] = useState<Step[] | null>(null)
  const [error, setError] = useState("")
  useEffect(() => {
    fetch(`/api/site-events/visit?session=${encodeURIComponent(session)}`, { credentials: "include" })
      .then(async (r) => (r.ok ? r.json() : Promise.reject(new Error((await r.json().catch(() => ({}))).error || "Failed to load"))))
      .then((d) => setSteps(d.steps))
      .catch((e) => setError(e.message))
  }, [session])
  if (error) return <p className="p-3 text-sm text-destructive">{error}</p>
  if (!steps) return <p className="p-3 text-sm text-muted-foreground">Loading…</p>
  // Show "left page" times next to the page they belong to instead of as separate rows.
  const rows: (Step & { stayed?: number | null })[] = []
  for (const s of steps) {
    if (s.type === "leave") {
      const last = [...rows].reverse().find((r) => r.type === "pageview" && r.path === s.path && r.stayed === undefined)
      if (last) last.stayed = s.seconds
      continue
    }
    rows.push({ ...s })
  }
  return (
    <ol className="space-y-1.5 p-3">
      {rows.map((s, i) => (
        <li key={i} className="flex flex-wrap items-center gap-2 text-sm">
          <span className="w-16 shrink-0 font-mono text-xs text-muted-foreground">{s.at}</span>
          <TypeBadge type={s.type} />
          <a href={SITE + s.path} target="_blank" rel="noreferrer" className="break-all text-primary hover:underline">
            {s.path}
          </a>
          {s.type === "pageview" && <span className="text-xs text-muted-foreground">stayed {duration(s.stayed ?? null)}</span>}
          {s.type !== "pageview" && s.source && <span className="text-xs text-muted-foreground">button: {nice(s.source)}</span>}
          {s.item && <span className="text-xs text-muted-foreground">· {s.item}</span>}
        </li>
      ))}
    </ol>
  )
}

export default function AnalyticsPage() {
  const { hasPermission } = useAuth()
  const canExport = hasPermission("export_data")
  const [days, setDays] = useState("30")
  const [data, setData] = useState<Report | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [open, setOpen] = useState<string | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    setError("")
    fetch(`/api/site-events/summary?days=${days}`, { credentials: "include", cache: "no-store" })
      .then(async (r) => (r.ok ? r.json() : Promise.reject(new Error((await r.json().catch(() => ({}))).error || "Failed to load"))))
      .then((d: Report) => setData(d))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [days])
  useEffect(load, [load])

  const t = data?.totals
  const whatsappButtons = useMemo(() => (data?.buttons || []).filter((b) => b.type === "whatsapp"), [data])
  const otherButtons = useMemo(() => (data?.buttons || []).filter((b) => b.type !== "whatsapp"), [data])
  const daily = useMemo(() => (data?.daily || []).map((d) => ({ ...d, label: d.day.slice(5) })), [data])

  return (
    <DashboardLayout title="Analytics" description="Website visitors, WhatsApp clicks and what visitors do on alsubaiha.ae." requiredPermission="view_analytics">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Website activity</h2>
            {data && (
              <p className="text-xs text-muted-foreground">
                {data.range.from === data.range.to ? data.range.from : `${data.range.from} to ${data.range.to}`} · UAE time · speed tests and search bots are not counted
              </p>
            )}
          </div>
          <div className="flex gap-2">
            {canExport && data && (
              <ExportDialog
                title="Website pages"
                data={data.pages as any}
                fields={[
                  { key: "path", label: "Page", default: true },
                  { key: "views", label: "Views", default: true },
                  { key: "visitors", label: "Visitors", default: true },
                  { key: "whatsapp", label: "WhatsApp clicks", default: true },
                  { key: "phone", label: "Phone clicks", default: true },
                  { key: "email", label: "Email clicks", default: true },
                  { key: "avgSeconds", label: "Average seconds on page", default: true },
                ]}
                filename="website-pages"
              />
            )}
            <Button variant="outline" size="icon" onClick={load} aria-label="Refresh">
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
            <Select value={days} onValueChange={setDays}>
              <SelectTrigger className="w-40 bg-secondary">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PERIODS.map((p) => (
                  <SelectItem key={p.value} value={p.value}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {error && (
          <Card>
            <CardContent className="p-4 text-sm text-destructive">Could not load the numbers: {error}</CardContent>
          </Card>
        )}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <Stat icon={Users} label="Visitors" value={t ? fmt(t.visitors) : "–"} hint={t ? `${fmt(t.sessions)} visits` : undefined} tone="bg-primary/10 text-primary" />
          <Stat icon={Eye} label="Page views" value={t ? fmt(t.pageviews) : "–"} hint={t && t.sessions ? `${(t.pageviews / t.sessions).toFixed(1)} pages per visit` : undefined} tone="bg-violet-500/10 text-violet-500" />
          <Stat icon={MessageCircle} label="WhatsApp clicks" value={t ? fmt(t.whatsapp) : "–"} tone="bg-emerald-500/10 text-emerald-500" />
          <Stat icon={Phone} label="Phone clicks" value={t ? fmt(t.phone) : "–"} tone="bg-blue-500/10 text-blue-500" />
          <Stat icon={Mail} label="Email clicks" value={t ? fmt(t.email) : "–"} tone="bg-amber-500/10 text-amber-500" />
          <Stat icon={Percent} label="Visits with an enquiry" value={t ? `${t.enquiryRate}%` : "–"} hint="tapped WhatsApp, phone or email" tone="bg-rose-500/10 text-rose-500" />
        </div>

        <Tabs defaultValue="overview">
          <TabsList className="flex-wrap">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="pages">Pages</TabsTrigger>
            <TabsTrigger value="whatsapp">WhatsApp clicks</TabsTrigger>
            <TabsTrigger value="sources">Where visitors come from</TabsTrigger>
            <TabsTrigger value="activity">Visitor activity</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Visitors per day</CardTitle>
                <CardDescription>People and pages opened each day</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                {daily.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={daily}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis dataKey="label" fontSize={12} />
                      <YAxis allowDecimals={false} fontSize={12} />
                      <Tooltip />
                      <Legend />
                      <Area type="monotone" dataKey="pageviews" name="Page views" stroke="#8b5cf6" fill="#8b5cf6" fillOpacity={0.15} />
                      <Area type="monotone" dataKey="visitors" name="Visitors" stroke="#0ea5e9" fill="#0ea5e9" fillOpacity={0.25} />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <Empty />
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Enquiries per day</CardTitle>
                <CardDescription>Taps on WhatsApp, phone and email</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                {daily.some((d) => enquiries(d) > 0) ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={daily}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis dataKey="label" fontSize={12} />
                      <YAxis allowDecimals={false} fontSize={12} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="whatsapp" name="WhatsApp" stackId="a" fill="#10b981" />
                      <Bar dataKey="phone" name="Phone" stackId="a" fill="#3b82f6" />
                      <Bar dataKey="email" name="Email" stackId="a" fill="#f59e0b" />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <Empty text="No WhatsApp, phone or email taps in this period yet." />
                )}
              </CardContent>
            </Card>
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Phone or computer</CardTitle>
                </CardHeader>
                <CardContent>
                  {data?.devices.length ? (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Device</TableHead>
                          <TableHead className="text-right">Visitors</TableHead>
                          <TableHead className="text-right">WhatsApp</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data.devices.map((d) => (
                          <TableRow key={d.device}>
                            <TableCell className="flex items-center gap-2 capitalize">
                              <DeviceIcon device={d.device} /> {d.device}
                            </TableCell>
                            <TableCell className="text-right">{fmt(d.visitors)}</TableCell>
                            <TableCell className="text-right">{fmt(d.whatsapp)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  ) : (
                    <Empty />
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Latest enquiries</CardTitle>
                  <CardDescription>The most recent WhatsApp, phone and email taps</CardDescription>
                </CardHeader>
                <CardContent>
                  {data?.recent.length ? (
                    <ul className="space-y-2 text-sm">
                      {data.recent.slice(0, 10).map((r, i) => (
                        <li key={i} className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-muted-foreground">{r.at}</span>
                          <TypeBadge type={r.type} />
                          <span className="break-all">{r.path}</span>
                          <span className="text-xs text-muted-foreground">
                            {nice(r.source)} · {r.channel}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <Empty text="No enquiries in this period yet." />
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="pages">
            <Card>
              <CardHeader>
                <CardTitle>Pages</CardTitle>
                <CardDescription>Which pages people open, how long they stay, and where they tap WhatsApp (pages with enquiries first)</CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                {data?.pages.length ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Page</TableHead>
                        <TableHead className="text-right">Views</TableHead>
                        <TableHead className="text-right">Visitors</TableHead>
                        <TableHead className="text-right">Avg. time</TableHead>
                        <TableHead className="text-right">WhatsApp</TableHead>
                        <TableHead className="text-right">Phone</TableHead>
                        <TableHead className="text-right">Email</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.pages.map((p) => (
                        <TableRow key={p.path}>
                          <TableCell className="max-w-[360px]">
                            <a href={SITE + p.path} target="_blank" rel="noreferrer" className="break-all text-primary hover:underline">
                              {p.path}
                            </a>
                            {p.pageType && <span className="ml-2 text-xs text-muted-foreground">{nice(p.pageType)}</span>}
                          </TableCell>
                          <TableCell className="text-right">{fmt(p.views)}</TableCell>
                          <TableCell className="text-right">{fmt(p.visitors)}</TableCell>
                          <TableCell className="text-right">{duration(p.avgSeconds)}</TableCell>
                          <TableCell className="text-right font-medium text-emerald-600">{p.whatsapp ? fmt(p.whatsapp) : "–"}</TableCell>
                          <TableCell className="text-right">{p.phone ? fmt(p.phone) : "–"}</TableCell>
                          <TableCell className="text-right">{p.email ? fmt(p.email) : "–"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  <Empty />
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="whatsapp" className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>WhatsApp clicks by button</CardTitle>
                  <CardDescription>Which WhatsApp button people tapped</CardDescription>
                </CardHeader>
                <CardContent>
                  {whatsappButtons.length ? (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Button</TableHead>
                          <TableHead className="text-right">Clicks</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {whatsappButtons.map((b) => (
                          <TableRow key={b.source}>
                            <TableCell>{nice(b.source)}</TableCell>
                            <TableCell className="text-right">{fmt(b.clicks)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  ) : (
                    <Empty text="No WhatsApp clicks in this period yet." />
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>WhatsApp clicks by page</CardTitle>
                  <CardDescription>The page people were on when they tapped WhatsApp</CardDescription>
                </CardHeader>
                <CardContent>
                  {data?.pages.some((p) => p.whatsapp) ? (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Page</TableHead>
                          <TableHead className="text-right">Clicks</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data.pages
                          .filter((p) => p.whatsapp)
                          .sort((a, b) => b.whatsapp - a.whatsapp)
                          .map((p) => (
                            <TableRow key={p.path}>
                              <TableCell className="break-all">{p.path}</TableCell>
                              <TableCell className="text-right">{fmt(p.whatsapp)}</TableCell>
                            </TableRow>
                          ))}
                      </TableBody>
                    </Table>
                  ) : (
                    <Empty text="No WhatsApp clicks in this period yet." />
                  )}
                </CardContent>
              </Card>
            </div>
            {otherButtons.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Phone and email clicks by button</CardTitle>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableBody>
                      {otherButtons.map((b) => (
                        <TableRow key={b.type + b.source}>
                          <TableCell>
                            <TypeBadge type={b.type} />
                          </TableCell>
                          <TableCell>{nice(b.source)}</TableCell>
                          <TableCell className="text-right">{fmt(b.clicks)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="sources" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Where visitors come from</CardTitle>
                <CardDescription>Google, Snapchat, Instagram, direct… and how many of them tap WhatsApp</CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                {data?.channels.length ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Source</TableHead>
                        <TableHead className="text-right">Visitors</TableHead>
                        <TableHead className="text-right">Visits</TableHead>
                        <TableHead className="text-right">Page views</TableHead>
                        <TableHead className="text-right">WhatsApp</TableHead>
                        <TableHead className="text-right">Phone</TableHead>
                        <TableHead className="text-right">Email</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.channels.map((c) => (
                        <TableRow key={c.channel}>
                          <TableCell className="font-medium">{c.channel}</TableCell>
                          <TableCell className="text-right">{fmt(c.visitors)}</TableCell>
                          <TableCell className="text-right">{fmt(c.sessions)}</TableCell>
                          <TableCell className="text-right">{fmt(c.pageviews)}</TableCell>
                          <TableCell className="text-right font-medium text-emerald-600">{c.whatsapp ? fmt(c.whatsapp) : "–"}</TableCell>
                          <TableCell className="text-right">{c.phone ? fmt(c.phone) : "–"}</TableCell>
                          <TableCell className="text-right">{c.email ? fmt(c.email) : "–"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  <Empty />
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Ad campaigns</CardTitle>
                <CardDescription>
                  Visits from links with campaign tags, e.g. alsubaiha.ae/welcome?utm_source=snapchat&amp;utm_campaign=majlis-dec
                </CardDescription>
              </CardHeader>
              <CardContent>
                {data?.campaigns.length ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Source</TableHead>
                        <TableHead>Campaign</TableHead>
                        <TableHead className="text-right">Visitors</TableHead>
                        <TableHead className="text-right">WhatsApp</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.campaigns.map((c, i) => (
                        <TableRow key={i}>
                          <TableCell>{c.source || "–"}</TableCell>
                          <TableCell>{c.campaign || "–"}</TableCell>
                          <TableCell className="text-right">{fmt(c.visitors)}</TableCell>
                          <TableCell className="text-right font-medium text-emerald-600">{c.whatsapp ? fmt(c.whatsapp) : "–"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  <Empty text="No tagged campaign visits in this period yet." />
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="activity">
            <Card>
              <CardHeader>
                <CardTitle>Visitor activity</CardTitle>
                <CardDescription>
                  The latest 100 visits. Open one to see every page the visitor opened, how long they stayed and what they tapped. Visitors are anonymous: no
                  names, numbers or IP addresses are stored.
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                {data?.visits.length ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-8" />
                        <TableHead>Started</TableHead>
                        <TableHead>Visitor</TableHead>
                        <TableHead>Came from</TableHead>
                        <TableHead>First page</TableHead>
                        <TableHead className="text-right">Pages</TableHead>
                        <TableHead className="text-right">Time</TableHead>
                        <TableHead>Enquiry</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.visits.map((v) => {
                        const isOpen = open === v.session
                        return (
                          <Fragment key={v.session}>
                            <TableRow className="cursor-pointer" onClick={() => setOpen(isOpen ? null : v.session)}>
                              <TableCell>{isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</TableCell>
                              <TableCell className="whitespace-nowrap font-mono text-xs">{v.started}</TableCell>
                              <TableCell className="whitespace-nowrap text-xs">
                                <span className="inline-flex items-center gap-1">
                                  <DeviceIcon device={v.device} /> #{v.visitor.slice(0, 6)}
                                </span>
                                {v.visitNumber > 1 && <span className="ml-1 text-muted-foreground">· returning ({v.visitNumber} visits)</span>}
                              </TableCell>
                              <TableCell className="text-sm">
                                {v.channel}
                                {v.campaign && <span className="block text-xs text-muted-foreground">{v.campaign}</span>}
                              </TableCell>
                              <TableCell className="max-w-[240px] break-all text-sm">{v.landing || "–"}</TableCell>
                              <TableCell className="text-right">{v.pages}</TableCell>
                              <TableCell className="whitespace-nowrap text-right text-sm">{v.minutes < 1 ? "<1 min" : `${v.minutes} min`}</TableCell>
                              <TableCell className="space-x-1 whitespace-nowrap">
                                {v.whatsapp > 0 && <TypeBadge type="whatsapp" />}
                                {v.phone > 0 && <TypeBadge type="phone" />}
                                {v.email > 0 && <TypeBadge type="email" />}
                                {!enquiries(v) && <span className="text-xs text-muted-foreground">–</span>}
                              </TableCell>
                            </TableRow>
                            {isOpen && (
                              <TableRow className="bg-muted/30 hover:bg-muted/30">
                                <TableCell colSpan={8} className="p-0">
                                  <VisitSteps session={v.session} />
                                </TableCell>
                              </TableRow>
                            )}
                          </Fragment>
                        )
                      })}
                    </TableBody>
                  </Table>
                ) : (
                  <Empty text="No visits recorded in this period yet." />
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {hasPermission("manage_team") && <AnalyticsAccessCard />}
      </div>
    </DashboardLayout>
  )
}
