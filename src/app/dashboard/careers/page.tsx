"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiBase, fmt, getSession } from "@/lib/api";
import { Card, Empty, ErrorBox, Loading, PageTitle, Pill } from "@/components/ui";

type Application = {
  id: string;
  role: "sales" | "inventor";
  name: string;
  email: string;
  phone: string | null;
  city: string | null;
  why: string | null;
  answer: string | null;
  before: string | null;
  start: string | null;
  links: Record<string, string>;
  resume_name: string | null;
  status: string;
  created_at: string | null;
};

const STATUSES = ["new", "maybe", "talking", "no", "hired"] as const;
const ROLE = { sales: { label: "Seller", tone: "sky" }, inventor: { label: "Inventor", tone: "lime" } } as const;
const QUESTION = { sales: "Something they sold", inventor: "Something they made" } as const;

function href(v: string) {
  if (v.startsWith("@")) return `https://instagram.com/${v.slice(1)}`;
  return v;
}

async function downloadResume(a: Application) {
  const res = await fetch(`${apiBase()}/admin/careers/${a.id}/resume`, { headers: { Authorization: `Bearer ${getSession() ?? ""}` } });
  if (!res.ok) return alert("Couldn't get the resume.");
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = a.resume_name || "resume";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function Answer({ label, text }: { label: string; text: string | null }) {
  if (!text) return null;
  return (
    <div>
      <p className="text-[12px] text-muted">{label}</p>
      <p className="mt-0.5 whitespace-pre-wrap text-[14px] leading-relaxed">{text}</p>
    </div>
  );
}

export default function CareersPage() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<string>("new");
  const [role, setRole] = useState<string>("");
  const q = useQuery({
    queryKey: ["careers", status, role],
    queryFn: () => api<{ items: Application[]; counts: Record<string, number> }>(`/admin/careers?${new URLSearchParams({ ...(status ? { status } : {}), ...(role ? { role } : {}) })}`),
  });
  const update = useMutation({
    mutationFn: ({ id, next }: { id: string; next: string }) => api(`/admin/careers/${id}`, { method: "PATCH", body: JSON.stringify({ status: next }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["careers"] }),
  });
  const counts = q.data?.counts ?? {};

  return (
    <>
      <PageTitle title="Job applications" subtitle="People who applied on lazur.app/careers."
        actions={
          <div className="flex flex-wrap gap-2">
            <div className="flex rounded-full bg-card p-1">
              {[["", "Both jobs"], ["sales", "Seller"], ["inventor", "Inventor"]].map(([v, l]) => (
                <button key={v} onClick={() => setRole(v)} className={`rounded-full px-4 py-2 text-[13px] font-medium ${role === v ? "bg-ink text-white" : "text-muted"}`}>{l}</button>
              ))}
            </div>
            <div className="flex rounded-full bg-card p-1">
              {[...STATUSES, ""].map((s) => (
                <button key={s || "all"} onClick={() => setStatus(s)} className={`rounded-full px-4 py-2 text-[13px] font-medium capitalize ${status === s ? "bg-ink text-white" : "text-muted"}`}>
                  {s || "all"}{s && counts[s] ? ` · ${counts[s]}` : ""}
                </button>
              ))}
            </div>
          </div>
        } />
      {q.isLoading ? <Loading /> : q.error || !q.data ? <ErrorBox error={q.error} /> : q.data.items.length ? (
        <div className="grid gap-4">
          {q.data.items.map((a) => (
            <Card key={a.id} className="p-5">
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <Pill tone={ROLE[a.role]?.tone ?? "gray"}>{ROLE[a.role]?.label ?? a.role}</Pill>
                <span className="text-[16px] font-semibold">{a.name}</span>
                <a href={`mailto:${a.email}`} className="text-[13px] text-muted hover:text-ink">{a.email}</a>
                {a.phone ? <span className="text-[13px] text-muted">{a.phone}</span> : null}
                <span className="text-[12px] text-faint">{[a.city, a.start ? `can start: ${a.start.toLowerCase()}` : null, fmt.ago(a.created_at)].filter(Boolean).join(" · ")}</span>
                <div className="ml-auto flex gap-1.5">
                  {STATUSES.map((s) => (
                    <button key={s} onClick={() => update.mutate({ id: a.id, next: s })}
                      className={`rounded-full px-3 py-1 text-[12px] capitalize ${a.status === s ? "bg-ink text-white" : "bg-surface hover:bg-line"}`}>{s}</button>
                  ))}
                </div>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                <Answer label="Why this job" text={a.why} />
                <Answer label={QUESTION[a.role] ?? "Their answer"} text={a.answer} />
                <Answer label="What they did before" text={a.before} />
              </div>
              {Object.keys(a.links).length || a.resume_name ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  {Object.entries(a.links).map(([k, v]) => (
                    <a key={k} href={href(v)} target="_blank" rel="noopener noreferrer" className="rounded-full bg-surface px-3 py-1.5 text-[12px] capitalize hover:bg-line">{k}</a>
                  ))}
                  {a.resume_name ? (
                    <button onClick={() => downloadResume(a)} className="rounded-full bg-lime px-3 py-1.5 text-[12px] font-medium">Resume · {a.resume_name}</button>
                  ) : null}
                </div>
              ) : null}
            </Card>
          ))}
        </div>
      ) : <Empty>No {status || ""} applications yet.</Empty>}
    </>
  );
}
