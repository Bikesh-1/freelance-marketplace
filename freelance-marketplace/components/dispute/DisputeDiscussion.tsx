"use client";

import { useCallback, useEffect, useState } from "react";

type Comment = {
  id: string;
  body: string;
  createdAt: string;
  author: { id: string; name: string; role: string };
};

type Dispute = {
  id: string;
  status: string;
  comments: Comment[];
};

export default function DisputeDiscussion({ milestoneId, readOnly = false }: { milestoneId: string; readOnly?: boolean }) {
  const [dispute, setDispute] = useState<Dispute | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const loadDiscussion = useCallback(async () => {
    try {
      setError("");
      const response = await fetch(`/api/dispute?milestoneId=${encodeURIComponent(milestoneId)}`, {
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not load dispute discussion");
      setDispute(data.disputes?.[0] ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load discussion");
    } finally {
      setLoading(false);
    }
  }, [milestoneId]);

  useEffect(() => {
    void loadDiscussion();
  }, [loadDiscussion]);

  const handleSend = async () => {
    const body = message.trim();
    if (!body || !dispute || sending) return;

    setSending(true);
    setError("");
    try {
      const response = await fetch(`/api/dispute/${encodeURIComponent(dispute.id)}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not post your response");
      setDispute((current) => current
        ? { ...current, comments: [...current.comments, data.comment] }
        : current
      );
      setMessage("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post your response");
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return <div className="mt-4 animate-pulse rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-xs text-neutral-500">Loading dispute discussion…</div>;
  }

  if (!dispute) {
    return <div className="mt-4 rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-xs text-neutral-500">{error || "Dispute details are not available."}</div>;
  }

  const isClosed = dispute.status === "RESOLVED" || dispute.status === "REJECTED";

  return (
    <section className="mt-4 rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-neutral-950">Dispute discussion</h4>
          <p className="mt-1 text-xs text-neutral-500">Both the client and freelancer can share their side with the other party and the admin.</p>
        </div>
        <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-neutral-600">
          {dispute.comments.length} {dispute.comments.length === 1 ? "response" : "responses"}
        </span>
      </div>

      <div className="mt-4 space-y-3">
        {dispute.comments.length === 0 ? (
          <p className="rounded-xl bg-neutral-50 px-3 py-4 text-center text-xs text-neutral-500">No responses yet. The other party can add their point of view here.</p>
        ) : (
          dispute.comments.map((comment) => (
            <article key={comment.id} className="rounded-xl border border-neutral-100 bg-neutral-50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-neutral-900">{comment.author.name} <span className="ml-1 font-medium text-neutral-500">· {comment.author.role}</span></p>
                <time className="text-[10px] text-neutral-400">{new Date(comment.createdAt).toLocaleString()}</time>
              </div>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-neutral-700">{comment.body}</p>
            </article>
          ))
        )}
      </div>

      {error && <p role="alert" className="mt-3 text-xs font-medium text-red-600">{error}</p>}

      {isClosed || readOnly ? (
        <p className="mt-4 rounded-xl bg-neutral-100 px-3 py-3 text-xs text-neutral-500">{isClosed ? "This dispute is closed. New responses are disabled." : "Admin view: participant responses are visible here."}</p>
      ) : (
        <div className="mt-4 border-t border-neutral-100 pt-4">
          <label htmlFor={`dispute-response-${milestoneId}`} className="mb-2 block text-xs font-semibold text-neutral-800">Add your point of view</label>
          <textarea
            id={`dispute-response-${milestoneId}`}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            rows={3}
            maxLength={5000}
            placeholder="Explain your side of the situation and add relevant context…"
            disabled={sending}
            className="w-full resize-y rounded-xl border border-neutral-200 bg-white px-3 py-3 text-sm leading-6 text-neutral-900 outline-none placeholder:text-neutral-400 focus:border-neutral-500 disabled:opacity-60"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] text-neutral-400">{message.length}/5000 characters</span>
            <button
              type="button"
              onClick={handleSend}
              disabled={sending || !message.trim()}
              className="rounded-xl bg-neutral-950 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sending ? "Posting…" : "Post response"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
