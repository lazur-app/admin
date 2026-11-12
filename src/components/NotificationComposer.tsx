"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, X } from "lucide-react";
import { ApiError, api, fmt } from "@/lib/api";
import type { Audience } from "@/components/EmailComposer";
import { Pill } from "@/components/ui";

type Preview = {
  recipients: number; app_ready: number; old_app: number; min_app_version: string; expire_days: number;
  placeholders: string[];
  sample: { id: string; email: string; name: string | null; app_version: string | null }[];
  rendered: { to: string | null; title: string; body: string };
  confirm_token: string;
};
type SendResult = { batch_id: string; sent: number; app_ready: number; old_app: number };

const field = "w-full rounded-2xl bg-surface px-4 py-3 text-[14px] outline-none placeholder:text-faint";

/** Sends a macOS notification through the Lazur app to one person or everyone matching the Users filters. */
export function NotificationComposer({ audience, onClose }: { audience: Audience; onClose: () => void }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [stage, setStage] = useState<"compose" | "confirm" | "done">("compose");
  const [notice, setNotice] = useState<string | null>(null);
  // One id per send: the server refuses a second send with the same id (double clicks, retries).
  const batchId = useRef(crypto.randomUUID());

  const request = useMemo(() => ({
    title, body, ...(audience.userIds ? { user_ids: audience.userIds } : { filter: audience.filter ?? {} }),
  }), [title, body, audience]);

  const [debounced, setDebounced] = useState(request);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(request), 350);
    return () => clearTimeout(id);
  }, [request]);
  const ready = Boolean(debounced.title.trim() && debounced.body.trim());
  const preview = useQuery({
    queryKey: ["notification-preview", JSON.stringify(debounced)],
    queryFn: () => api<Preview>("/admin/notifications/preview", { method: "POST", body: JSON.stringify(debounced) }),
    enabled: ready && stage !== "done",
    placeholderData: (prev) => prev,
  });
  const p = preview.data;
  const stale = request !== debounced || preview.isFetching;

  const send = useMutation({
    mutationFn: () => api<SendResult>("/admin/notifications/send", {
      method: "POST",
      body: JSON.stringify({ ...debounced, batch_id: batchId.current, confirm_token: p!.confirm_token }),
    }),
    onSuccess: () => {
      setStage("done");
      void qc.invalidateQueries({ queryKey: ["notifications"] });
      void qc.invalidateQueries({ queryKey: ["user-notifications"] });
    },
    onError: (e) => {
      setStage("compose");
      if (e instanceof ApiError && e.status === 409) void preview.refetch();
      setNotice(e instanceof Error ? e.message : "Sending failed");
    },
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !send.isPending) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, send.isPending]);

  const canSend = ready && !stale && Boolean(p?.recipients) && !preview.error;
  const result = send.data;
  const shownTitle = p && !stale ? p.rendered.title : title;
  const shownBody = p && !stale ? p.rendered.body : body;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/30 p-3 md:p-8" onMouseDown={(e) => { if (e.target === e.currentTarget && !send.isPending) onClose(); }}>
      <div className="w-full max-w-[960px] rounded-[28px] bg-card p-5 shadow-[0_24px_80px_rgba(0,0,0,0.25)] md:p-7">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-[24px] font-semibold tracking-tight">Notify {audience.label}</h2>
            <p className="mt-1 text-[13px] text-muted">
              {p ? `${fmt.num(p.recipients)} ${p.recipients === 1 ? "person gets" : "people get"} this as a Mac notification from Lazur` : "Shows up as a Mac notification from the Lazur app."}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={send.isPending} className="rounded-full bg-surface p-2.5 text-muted hover:text-ink disabled:opacity-40" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        {stage === "done" && result ? (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-3">
              <Pill tone="lime">{fmt.num(result.sent)} queued</Pill>
              {result.old_app ? <Pill tone="peach">{fmt.num(result.old_app)} on an older app</Pill> : null}
            </div>
            <p className="text-[13px] text-muted">
              The app checks every few minutes, so it shows up shortly for anyone with Lazur open. People who open Lazur later see it then
              (within {p?.expire_days ?? 14} days).
              {result.old_app ? ` ${fmt.num(result.old_app)} ${result.old_app === 1 ? "is" : "are"} on a version before ${p?.min_app_version ?? "0.1.13"} and will see it once they update.` : ""}
            </p>
            <button type="button" onClick={onClose} className="rounded-full bg-ink px-5 py-2.5 text-[14px] font-medium text-white">Done</button>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="space-y-4">
              <label className="block">
                <span className="mb-1.5 flex justify-between text-[12px] text-muted">Title <span className="text-faint">{title.length}/120</span></span>
                <input value={title} onChange={(e) => { setTitle(e.target.value); setStage("compose"); }} maxLength={120} placeholder="New: ask Lazur to book meetings" className={field} />
              </label>
              <label className="block">
                <span className="mb-1.5 flex justify-between text-[12px] text-muted">Message <span className="text-faint">{body.length}/500</span></span>
                <textarea value={body} onChange={(e) => { setBody(e.target.value); setStage("compose"); }} rows={5} maxLength={500}
                  placeholder="Hi {first_name}, …" className={`${field} resize-y leading-relaxed`} />
              </label>
              <p className="text-[12px] text-faint">Fills in per person: {"{first_name}"}. macOS shows about two lines of the message, so keep it short.</p>
            </div>

            <div className="flex min-w-0 flex-col gap-4">
              {/* What it looks like on their Mac */}
              <div className="rounded-[22px] bg-gradient-to-br from-[#c7d2fe] via-[#e9d5ff] to-[#fbcfe8] p-5">
                <div className={`flex gap-3 rounded-[18px] bg-white/80 p-3.5 shadow-[0_8px_24px_rgba(0,0,0,0.12)] backdrop-blur transition-opacity ${stale && ready ? "opacity-70" : ""}`}>
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-ink text-white"><Bell className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="truncate text-[13px] font-semibold text-ink">{shownTitle || "Title"}</p>
                      <span className="shrink-0 text-[11px] text-muted">now</span>
                    </div>
                    <p className="line-clamp-2 text-[13px] leading-snug text-ink/80">{shownBody || "Message"}</p>
                  </div>
                </div>
                {p?.rendered.to ? <p className="mt-2 text-center text-[11px] text-ink/60">as {p.rendered.to} sees it</p> : null}
              </div>

              {preview.error ? (
                <p className="rounded-2xl bg-rose/30 px-4 py-3 text-[13px]">{preview.error instanceof Error ? preview.error.message : "Preview failed"}</p>
              ) : null}
              {p && p.old_app ? (
                <p className="rounded-2xl bg-peach/50 px-4 py-3 text-[13px]">
                  {fmt.num(p.old_app)} of {fmt.num(p.recipients)} {p.old_app === 1 ? "is" : "are"} on an app older than {p.min_app_version} (or never opened it), so they&apos;ll only see it after
                  updating, if that&apos;s within {p.expire_days} days.
                </p>
              ) : null}
              {p?.sample.length ? (
                <div className="text-[12px] text-muted">
                  <p className="mb-1.5 text-faint">Who gets it{p.recipients > p.sample.length ? ` (first ${p.sample.length} of ${fmt.num(p.recipients)})` : ""}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {p.sample.map((r) => (
                      <span key={r.id} className="rounded-full bg-surface px-2.5 py-1">{r.email}{r.app_version ? ` · ${r.app_version}` : ""}</span>
                    ))}
                  </div>
                </div>
              ) : !ready ? <p className="text-[13px] text-muted">Write a title and a message to see who gets it.</p> : null}

              {notice ? <p className="text-[13px] text-muted">{notice}</p> : null}

              <div className="mt-auto flex flex-wrap items-center justify-end gap-2 pt-2">
                {stage === "confirm" ? (
                  <>
                    <button type="button" disabled={send.isPending} onClick={() => setStage("compose")} className="rounded-full px-4 py-2.5 text-[13px] text-muted hover:text-ink">Back</button>
                    <button type="button" disabled={!canSend || send.isPending} onClick={() => { setNotice(null); send.mutate(); }}
                      className="rounded-full bg-rose px-5 py-2.5 text-[13px] font-semibold disabled:opacity-40">
                      {send.isPending ? "Sending…" : `Yes, notify ${fmt.num(p?.recipients ?? 0)} now`}
                    </button>
                  </>
                ) : (
                  <button type="button" disabled={!canSend} onClick={() => { setNotice(null); setStage("confirm"); }}
                    className="rounded-full bg-ink px-5 py-2.5 text-[13px] font-semibold text-white disabled:opacity-40">
                    Notify {fmt.num(p?.recipients ?? 0)} {p?.recipients === 1 ? "person" : "people"}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
