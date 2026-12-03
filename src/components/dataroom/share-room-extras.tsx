"use client";

import { useEffect, useState } from "react";
import { MessageCircleQuestion, Send } from "lucide-react";
import { Button, Select, Textarea } from "@/components/ui/primitives";

interface Question {
  id: string;
  fileId: string | null;
  fileName: string | null;
  asker: string;
  question: string;
  answer: string | null;
  answeredBy: string | null;
  createdAt: string;
  answeredAt: string | null;
}

function newSessionId(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Sends a visit heartbeat every 30 seconds while the page is visible, so the company sees time spent. */
export function ShareHeartbeat({ token }: { token: string }) {
  useEffect(() => {
    let id: string;
    try {
      id = sessionStorage.getItem(`dr:${token}`) ?? newSessionId();
      sessionStorage.setItem(`dr:${token}`, id);
    } catch {
      id = newSessionId();
    }
    const beat = () => {
      if (document.visibilityState !== "visible") return;
      fetch(`/api/share/${encodeURIComponent(token)}/room`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "beat", sessionId: id }),
        keepalive: true,
      }).catch(() => {});
    };
    beat();
    const timer = window.setInterval(beat, 30_000);
    document.addEventListener("visibilitychange", beat);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", beat);
    };
  }, [token]);
  return null;
}

/** Questions and answers for this link only. */
export function ShareQuestions({ token, files }: { token: string; files: { id: string; name: string }[] }) {
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [text, setText] = useState("");
  const [fileId, setFileId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/share/${encodeURIComponent(token)}/room`)
      .then((r) => (r.ok ? r.json() : { questions: [] }))
      .then((j: { questions: Question[] }) => setQuestions(j.questions))
      .catch(() => setQuestions([]));
  }, [token]);

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/share/${encodeURIComponent(token)}/room`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "ask", question: text.trim(), fileId: fileId || null }),
      });
      const j = (await res.json()) as { question?: Question; error?: string };
      if (!res.ok || !j.question) throw new Error(j.error ?? "Could not send the question.");
      setQuestions((qs) => [j.question!, ...(qs ?? [])]);
      setText("");
      setFileId("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the question.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <h2 className="text-sm font-semibold tracking-tight flex items-center gap-2">
        <MessageCircleQuestion className="h-4 w-4 text-accent" />
        Questions for the company
      </h2>
      <form onSubmit={ask} className="space-y-2 rounded-2xl border border-line/70 p-4 bg-white/60 dark:bg-surface/60">
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Ask about any document or number. Only you and the company can see your questions."
          rows={3}
          maxLength={2000}
          required
          aria-label="Your question"
        />
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
          {files.length > 0 ? (
            <Select value={fileId} onChange={(e) => setFileId(e.target.value)} aria-label="About a document" className="sm:max-w-xs">
              <option value="">General question</option>
              {files.map((f) => (
                <option key={f.id} value={f.id}>
                  About: {f.name}
                </option>
              ))}
            </Select>
          ) : (
            <span />
          )}
          <Button type="submit" size="sm" disabled={busy || text.trim().length < 3}>
            <Send className="h-3.5 w-3.5" />
            {busy ? "Sending…" : "Send question"}
          </Button>
        </div>
        {error && <p className="text-xs text-late">{error}</p>}
      </form>

      {questions && questions.length > 0 && (
        <ul className="space-y-2">
          {questions.map((q) => (
            <li key={q.id} className="rounded-2xl border border-line/70 p-4 space-y-2 bg-white/60 dark:bg-surface/60">
              <div className="text-xs text-fg-muted">
                {new Date(q.createdAt).toLocaleString("en-IN")}
                {q.fileName ? ` · about ${q.fileName}` : ""}
              </div>
              <p className="text-sm whitespace-pre-wrap break-words">{q.question}</p>
              {q.answer ? (
                <div className="rounded-xl bg-surface-subtle px-3 py-2">
                  <p className="text-xs font-semibold text-fg-secondary">Answer from {q.answeredBy ?? "the company"}</p>
                  <p className="text-sm whitespace-pre-wrap break-words mt-1">{q.answer}</p>
                </div>
              ) : (
                <p className="text-xs text-fg-muted">Waiting for an answer.</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
