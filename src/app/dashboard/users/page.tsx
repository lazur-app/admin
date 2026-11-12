"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api, fmt } from "@/lib/api";
import { isOlder } from "@/lib/versions";
import { SEGMENT_GROUPS, SEGMENTS } from "@/lib/segments";
import type { AppVersions, UserFilter, UserRow } from "@/lib/types";
import { Card, ErrorBox, Loading, PageTitle, Pill, planLabel, planTone } from "@/components/ui";
import { EmailComposer, type Audience } from "@/components/EmailComposer";
import { NotificationComposer } from "@/components/NotificationComposer";

type UsersResponse = { total: number; items: UserRow[]; segment: string | null; segment_label: string | null; from: string | null; to: string | null };

const LIMIT = 50;
const PRESETS = [7, 30, 90] as const;
const control = "h-11 rounded-full bg-card px-5 text-[14px] outline-none";

function Users() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const segment = params.get("segment") ?? "";
  const days = params.get("days") ?? "";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const onboarding = params.get("onboarding") ?? "";
  const version = params.get("version") ?? "";
  const [emailing, setEmailing] = useState<Audience | null>(null);
  const [notifying, setNotifying] = useState<Audience | null>(null);
  const versions = useQuery({ queryKey: ["app-versions"], queryFn: () => api<AppVersions>("/admin/app-versions"), staleTime: 60_000 });
  const latest = versions.data?.latest ?? null;
  const sort = params.get("sort") ?? "last_active";
  const page = Number(params.get("page") ?? 0);
  const [q, setQ] = useState(params.get("q") ?? "");
  const seg = SEGMENTS[segment];
  const custom = Boolean(from);
  // A range segment with no range picked uses 30 days (as the API does), so say so.
  const shownDays = !custom && (days || (seg?.range ? "30" : ""));

  /** Update the URL (the filters live there, so links and reloads keep them). */
  const set = (next: Record<string, string | null>, keepPage = false) => {
    // Read the live URL, not this render's params: the search debounce can fire after other changes.
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    if (!keepPage) p.delete("page");
    router.replace(`${pathname}?${p}`, { scroll: false });
  };

  // The top bar's search also lands here via ?q=.
  const urlQ = params.get("q") ?? "";
  const [seenUrlQ, setSeenUrlQ] = useState(urlQ);
  if (urlQ !== seenUrlQ) {
    setSeenUrlQ(urlQ);
    if (q.trim() !== urlQ) setQ(urlQ);
  }

  useEffect(() => {
    const t = setTimeout(() => {
      if (q.trim() !== (new URLSearchParams(window.location.search).get("q") ?? "")) set({ q: q.trim() || null });
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const query = new URLSearchParams({ limit: String(LIMIT), offset: String(page * LIMIT), sort });
  for (const [k, v] of Object.entries({ segment, days, from, to, onboarding, version, q: params.get("q") ?? "" })) if (v) query.set(k, v);
  const users = useQuery({
    queryKey: ["users", query.toString()],
    queryFn: () => api<UsersResponse>(`/admin/users?${query}`),
    placeholderData: (prev) => prev,
  });
  const data = users.data;

  const rangeText = data?.from
    ? data.from === data.to ? fmt.date(`${data.from}T00:00:00Z`) : `${fmt.date(`${data.from}T00:00:00Z`)} – ${fmt.date(`${data.to}T00:00:00Z`)}`
    : null;
  const filtered = Boolean(segment || days || from || onboarding || version || params.get("q"));

  /** The current filters, as the email API takes them: a bulk email reaches exactly this list. */
  const currentFilter = (): UserFilter => {
    const f: UserFilter = {};
    const qq = params.get("q")?.trim();
    if (qq) f.q = qq;
    if (segment) f.segment = segment;
    if (from) { f.from = from; f.to = to || from; }
    else if (days) f.days = Number(days);
    if (onboarding) f.onboarding = onboarding === "true";
    if (version) f.version = version;
    return f;
  };
  const versionLabel = version === "older" ? `older than ${latest ?? "the latest"}` : version === "unknown" ? "unknown version" : version;
  const emailAll = () => {
    if (!data) return;
    const label = version ? `everyone on ${versionLabel}` : `these ${fmt.num(data.total)} people`;
    setEmailing({ label, filter: currentFilter() });
  };
  const notifyAll = () => {
    if (!data) return;
    const label = !filtered ? `everyone (${fmt.num(data.total)})` : version ? `everyone on ${versionLabel}` : `these ${fmt.num(data.total)} people`;
    setNotifying({ label, filter: currentFilter() });
  };
  const subtitle = data
    ? [`${fmt.num(data.total)} ${data.total === 1 ? "person" : "people"}`, seg?.label ?? (data.from ? "Joined" : null), rangeText].filter(Boolean).join(" · ")
    : undefined;

  const copyEmails = () => {
    if (data) void navigator.clipboard.writeText(data.items.map((u) => u.email).join(", "));
  };

  return (
    <>
      <PageTitle title="Users" subtitle={subtitle}
        actions={filtered ? <button type="button" onClick={() => { setQ(""); router.replace(pathname); }} className="rounded-full bg-card px-4 py-2 text-[13px] text-muted hover:text-ink">Clear filters</button> : null} />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search email or name" className={`${control} w-[260px] placeholder:text-faint`} />
        <select value={segment} onChange={(e) => set({ segment: e.target.value || null })} className={`${control} pr-10`} aria-label="Who">
          <option value="">Everyone</option>
          {SEGMENT_GROUPS.map((g) => (
            <optgroup key={g.title} label={g.title}>
              {g.items.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </optgroup>
          ))}
        </select>

        {!seg || seg.range ? (
          <div className="flex items-center rounded-full bg-card p-1" role="group" aria-label="Date range">
            {!seg ? (
              <button type="button" onClick={() => set({ days: null, from: null, to: null })}
                className={`rounded-full px-4 py-2 text-[13px] font-medium ${!shownDays && !custom ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>All time</button>
            ) : null}
            {PRESETS.map((d) => (
              <button key={d} type="button" onClick={() => set({ days: String(d), from: null, to: null })}
                className={`rounded-full px-4 py-2 text-[13px] font-medium ${shownDays === String(d) ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>{d}d</button>
            ))}
            <button type="button" onClick={() => {
              const today = new Date().toISOString().slice(0, 10);
              set({ days: null, from: from || today, to: to || today });
            }} className={`rounded-full px-4 py-2 text-[13px] font-medium ${custom ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>Dates</button>
          </div>
        ) : null}
        {custom ? (
          <div className="flex items-center gap-2 text-[13px] text-muted">
            <input type="date" value={from} max={to || undefined} onChange={(e) => set({ from: e.target.value || null })} className={`${control} px-4`} aria-label="From" />
            to
            <input type="date" value={to} min={from || undefined} onChange={(e) => set({ to: e.target.value || null })} className={`${control} px-4`} aria-label="To" />
            <span className="text-[12px] text-faint">UTC days</span>
          </div>
        ) : null}

        <select value={onboarding} onChange={(e) => set({ onboarding: e.target.value || null })} className={`${control} pr-10`} aria-label="Onboarding">
          <option value="">Any onboarding</option>
          <option value="true">Finished onboarding</option>
          <option value="false">Not finished</option>
        </select>
        <select value={version} onChange={(e) => set({ version: e.target.value || null })} className={`${control} pr-10`} aria-label="App version">
          <option value="">Any app version</option>
          {versions.data ? (
            <>
              {latest && versions.data.outdated ? <option value="older">Older than {latest} ({fmt.num(versions.data.outdated)})</option> : null}
              {versions.data.versions.map((v) => (
                <option key={v.version} value={v.version}>{v.version}{v.latest ? " (latest)" : ""} · {fmt.num(v.users)}</option>
              ))}
              {versions.data.unknown ? <option value="unknown">Unknown version · {fmt.num(versions.data.unknown)}</option> : null}
            </>
          ) : version ? <option value={version}>{version}</option> : null}
        </select>
        <select value={sort} onChange={(e) => set({ sort: e.target.value === "last_active" ? null : e.target.value })} className={`${control} pr-10`} aria-label="Sort">
          <option value="last_active">Last active first</option>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
        {data?.items.length ? (
          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={copyEmails} className="rounded-full bg-card px-4 py-2 text-[13px] text-muted hover:text-ink">
              Copy {data.items.length} emails
            </button>
            <button type="button" onClick={notifyAll} className="rounded-full bg-card px-4 py-2 text-[13px] font-medium hover:text-ink">
              Notify all {fmt.num(data.total)}
            </button>
            {filtered ? (
              <button type="button" onClick={emailAll} className="rounded-full bg-ink px-4 py-2 text-[13px] font-medium text-white">
                Email all {fmt.num(data.total)}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {users.isLoading ? <Loading /> : users.error ? <ErrorBox error={users.error} /> : data ? (
        <Card className={`overflow-x-auto p-0 transition-opacity ${users.isFetching ? "opacity-60" : ""}`}>
          {data.items.length === 0 ? (
            <p className="px-6 py-10 text-center text-[14px] text-muted">No one matches these filters.</p>
          ) : (
            <table className="w-full min-w-[1080px] text-[14px]">
              <thead>
                <tr className="text-left text-[12px] text-muted">
                  {["Person", "Plan", "App", "Words (month)", "AI used (period)", "AI cost (30d)", "Onboarding", "Last active", "Joined", ""].map((h) => (
                    <th key={h} className="bg-surface px-5 py-3.5 font-medium first:rounded-tl-[28px] last:rounded-tr-[28px]">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.items.map((u) => (
                  <tr key={u.id} className="hover:bg-surface/60">
                    <td className="px-5 py-3.5">
                      <Link href={`/dashboard/users/${u.id}`} className="flex items-center gap-3">
                        {u.avatar_url ? <img src={u.avatar_url} alt="" className="h-9 w-9 rounded-full" /> : <span className="grid h-9 w-9 place-items-center rounded-full bg-surface text-[12px] font-semibold">{(u.name || u.email)[0].toUpperCase()}</span>}
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{u.name || u.email.split("@")[0]}</span>
                          <span className="block truncate text-[12px] text-muted">{u.email}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-5 py-3.5"><Pill tone={planTone(u.plan)}>{planLabel(u.plan)}</Pill>
                      {u.plan === "pro_trial" && u.trial_ends_at ? <span className="ml-2 text-[12px] text-muted">ends {fmt.date(u.trial_ends_at)}</span> : null}</td>
                    <td className="px-5 py-3.5">
                      {u.app_version ? <Pill tone={latest && isOlder(u.app_version, latest) ? "peach" : "gray"}>{u.app_version}</Pill> : <span className="text-faint">–</span>}
                      {u.last_emailed_at ? <span className="mt-1 block text-[11px] text-faint">emailed {fmt.ago(u.last_emailed_at)}</span> : null}
                    </td>
                    <td className="tabular px-5 py-3.5">{fmt.num(u.words_mtd)}</td>
                    <td className="tabular px-5 py-3.5">
                      {u.ai_pct == null ? <span className="text-faint">–</span> : (
                        <span className={u.ai_pct >= 100 ? "font-semibold text-red-600" : u.ai_pct >= 80 ? "font-semibold" : ""}>{Math.round(u.ai_pct)}%</span>
                      )}
                      <span className="mt-0.5 block text-[11px] text-faint">{fmt.num(u.actions_mtd)} actions</span>
                    </td>
                    <td className="tabular px-5 py-3.5">{fmt.usd(u.cost_30d_usd, 2)}</td>
                    <td className="px-5 py-3.5">{u.onboarding_completed ? <Pill tone="lime">Done</Pill> : <Pill>Not yet</Pill>}</td>
                    <td className="px-5 py-3.5 text-muted">{fmt.ago(u.last_active_at)}</td>
                    <td className="px-5 py-3.5 text-muted">{fmt.date(u.created_at)}</td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button type="button" onClick={() => setNotifying({ label: u.name || u.email, userIds: [u.id] })}
                          className="rounded-full bg-surface px-3.5 py-1.5 text-[12px] font-medium text-muted hover:text-ink">Notify</button>
                        <button type="button" onClick={() => setEmailing({ label: u.name || u.email, userIds: [u.id] })}
                          className="rounded-full bg-surface px-3.5 py-1.5 text-[12px] font-medium text-muted hover:text-ink">Email</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {data.total > LIMIT ? (
            <div className="flex items-center justify-end gap-2 p-4 text-[13px] text-muted">
              {page * LIMIT + 1}–{Math.min(data.total, (page + 1) * LIMIT)} of {fmt.num(data.total)}
              <button disabled={page === 0} onClick={() => set({ page: page - 1 ? String(page - 1) : null }, true)} className="rounded-full bg-surface px-4 py-2 text-ink disabled:opacity-40">Previous</button>
              <button disabled={(page + 1) * LIMIT >= data.total} onClick={() => set({ page: String(page + 1) }, true)} className="rounded-full bg-surface px-4 py-2 text-ink disabled:opacity-40">Next</button>
            </div>
          ) : null}
        </Card>
      ) : null}
      {notifying ? <NotificationComposer audience={notifying} onClose={() => setNotifying(null)} /> : null}
      {emailing ? <EmailComposer audience={emailing} initialKind={version || emailing.userIds ? "app_update" : "custom"} onClose={() => setEmailing(null)} /> : null}
    </>
  );
}

export default function UsersPage() {
  return <Suspense fallback={<Loading />}><Users /></Suspense>;
}
