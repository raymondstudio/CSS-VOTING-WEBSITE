"use client";

import { type FormEvent, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveAnnouncement } from "@/app/admin/announcements/actions";

type Election = { id: string; title: string };
type Announcement = {
  id: string;
  election_id: string | null;
  title: string;
  message: string;
  type: string;
  published_at: string | null;
  expires_at: string | null;
  visible: boolean;
};

function localDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function AdminAnnouncements({
  elections,
  announcements,
}: {
  elections: Election[];
  announcements: Announcement[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = {
      ...(editing ? { id: editing.id } : {}),
      electionId: String(form.get("election_id") ?? ""),
      title: String(form.get("title") ?? ""),
      message: String(form.get("message") ?? ""),
      type: String(form.get("type") ?? ""),
      publishedAt: String(form.get("published_at") ?? ""),
      expiresAt: String(form.get("expires_at") ?? ""),
      visible: form.get("visible") === "on",
    };
    setError("");
    setMessage("");
    startTransition(async () => {
      try {
        const result = await saveAnnouncement(input);
        if (result.error) {
          setError(result.error);
          return;
        }
        setMessage("Announcement saved.");
        setEditing(null);
        router.refresh();
      } catch {
        setError("Announcement could not be saved.");
      }
    });
  }

  return (
    <div className="mt-8 space-y-6">
      {error && <p role="alert" className="border-l-2 border-red bg-white px-5 py-4 text-sm text-navy">{error}</p>}
      {message && <p role="status" className="border-l-2 border-[#4f9a72] bg-white px-5 py-4 text-sm text-navy">{message}</p>}
      <section className="border border-navy/10 bg-white p-6">
        <h2 className="text-xl font-semibold text-navy">{editing ? "Edit announcement" : "Create announcement"}</h2>
        <form onSubmit={submit} className="mt-5 grid gap-4 md:grid-cols-2">
          <label>
            <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Election</span>
            <select name="election_id" defaultValue={editing?.election_id ?? ""} className="h-11 w-full border border-navy/15 bg-white px-3 text-sm">
              <option value="">All elections</option>
              {elections.map((election) => <option key={election.id} value={election.id}>{election.title}</option>)}
            </select>
          </label>
          <label>
            <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Notice type</span>
            <select name="type" defaultValue={editing?.type ?? "general"} className="h-11 w-full border border-navy/15 bg-white px-3 text-sm">
              {["general", "deadline", "emergency", "pause", "resume", "closure", "results"].map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </label>
          <label className="md:col-span-2">
            <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Title</span>
            <input required maxLength={200} name="title" defaultValue={editing?.title ?? ""} className="h-11 w-full border border-navy/15 px-3 text-sm" />
          </label>
          <label className="md:col-span-2">
            <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Message</span>
            <textarea required maxLength={10000} rows={4} name="message" defaultValue={editing?.message ?? ""} className="w-full border border-navy/15 p-3 text-sm" />
          </label>
          <label>
            <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Publish at</span>
            <input type="datetime-local" name="published_at" defaultValue={localDateTime(editing?.published_at ?? null)} className="h-11 w-full border border-navy/15 px-3 text-sm" />
          </label>
          <label>
            <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Expires at (optional)</span>
            <input type="datetime-local" name="expires_at" defaultValue={localDateTime(editing?.expires_at ?? null)} className="h-11 w-full border border-navy/15 px-3 text-sm" />
          </label>
          <label className="flex items-center gap-2 text-sm text-navy/65 md:col-span-2">
            <input type="checkbox" name="visible" defaultChecked={editing?.visible ?? false} />
            Visible when its publication time is reached
          </label>
          <div className="flex gap-3 md:col-span-2">
            <button disabled={pending} className="h-11 bg-cobalt px-5 text-sm font-bold text-white disabled:opacity-50">{editing ? "Save changes" : "Create notice"}</button>
            {editing && <button type="button" onClick={() => setEditing(null)} className="h-11 border border-navy/15 px-4 text-sm font-bold text-navy">Cancel</button>}
          </div>
        </form>
      </section>

      <section className="border border-navy/10 bg-white">
        <div className="border-b border-navy/10 p-6">
          <h2 className="text-xl font-semibold text-navy">Existing notices</h2>
          <p className="mt-1 text-sm text-navy/50">Notices are hidden until their publication time and disappear after expiry.</p>
        </div>
        <div className="divide-y divide-navy/8">
          {announcements.map((announcement) => (
            <article key={announcement.id} className="flex flex-col gap-3 p-6 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-cobalt">{announcement.type} · {announcement.visible ? "Visible" : "Hidden"}</p>
                <h3 className="mt-1 font-semibold text-navy">{announcement.title}</h3>
                <p className="mt-2 max-w-3xl whitespace-pre-wrap text-sm leading-6 text-navy/55">{announcement.message}</p>
                <p className="mt-2 text-xs text-navy/40">Publish: {announcement.published_at ? new Date(announcement.published_at).toLocaleString() : "Not scheduled"} · Expires: {announcement.expires_at ? new Date(announcement.expires_at).toLocaleString() : "No expiry"}</p>
              </div>
              <button type="button" onClick={() => setEditing(announcement)} className="h-10 border border-navy/15 px-4 text-xs font-bold text-navy">Edit</button>
            </article>
          ))}
          {!announcements.length && <p className="p-6 text-sm text-navy/50">No announcements have been created.</p>}
        </div>
      </section>
    </div>
  );
}
