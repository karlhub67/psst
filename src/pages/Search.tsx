import { useState, type FormEvent } from "react";
import { GiftArt } from "../components/gifts";
import { Button, ButtonLink, Card, Notice, TextField } from "../components/ui";
import { api, ApiError } from "../lib/api";
import type { DesignId } from "../components/gifts";
import { navigate } from "../lib/router";
import { tokenize } from "../lib/validate";

const MIN_LEN = 3;

export default function Search() {
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [results, setResults] = useState<{ design: DesignId }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [term, setTerm] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [code, setCode] = useState("");
  const [codeErr, setCodeErr] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const tokens = tokenize(q);
    if (tokens.length !== 1 || tokens[0].length < MIN_LEN) {
      setErr(`Search one word at a time, at least ${MIN_LEN} letters.`);
      setResults(null);
      return;
    }
    setErr(""); setBusy(true);
    try {
      const r = await api<{ results: { design: DesignId }[] }>(`/api/search?q=${encodeURIComponent(tokens[0])}`);
      setTerm(tokens[0]); setResults(r.results); setClaiming(false);
    } catch (x) { setErr(x instanceof ApiError ? x.message : "Search failed."); setResults(null); }
    finally { setBusy(false); }
  };

  const claim = async (e: FormEvent) => {
    e.preventDefault();
    setCodeErr("");
    try {
      const r = await api<{ ref: string }>("/api/claim", { method: "POST", body: { code } });
      navigate(`/gift/${r.ref}`);
    } catch (x) { setCodeErr(x instanceof ApiError ? x.message : "Couldn't check that code."); }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="font-display text-3xl text-blush-700">Find Your Secret Letters</h1>
      <p className="mt-1 text-sm text-ink/70">Search your name, a hobby, or a keyword like your school or workplace.</p>
      <Card className="mt-5">
        <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-start" noValidate>
          <TextField wrapperClass="flex-1" label="Keyword" value={q} onChange={(e) => setQ(e.target.value)} error={err} placeholder="e.g. a school or hobby" maxLength={30} />
          <Button type="submit" className="sm:mt-6" disabled={busy}>{busy ? "Searching…" : "Search"}</Button>
        </form>
      </Card>

      {results && (
        <section className="mt-6" aria-live="polite">
          {results.length === 0 ? (
            <p className="text-center text-sm text-ink/70">No mystery gifts found for “{term}”. Senders choose whether their gift can be found.</p>
          ) : (
            <ul className="space-y-3">
              {results.map((r, i) => (
                <li key={i}>
                  <Card className="flex items-center gap-4">
                    <GiftArt design={r.design} className="h-16 w-16 shrink-0" />
                    <div className="flex-1">
                      <p className="font-semibold">A mystery message was found!</p>
                      <p className="text-xs text-ink/60">Matched keyword: {term.toUpperCase()}</p>
                    </div>
                    <Button onClick={() => setClaiming(true)}>Open</Button>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {claiming && (
        <Card className="mt-6">
          <h2 className="font-display text-2xl">Prove it's yours</h2>
          <p className="mt-1 text-sm text-ink/75">A keyword match isn't proof this letter is meant for you. To open it, use one of these:</p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
            <li>The private link the sender gave you.</li>
            <li>A claim code from the sender (enter below).</li>
            <li>The Psst! account the gift was sent to.</li>
          </ul>
          <form onSubmit={claim} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-start" noValidate>
            <TextField wrapperClass="flex-1" label="Claim code" value={code} onChange={(e) => setCode(e.target.value)} error={codeErr} autoComplete="off" />
            <Button type="submit" className="sm:mt-6">Claim</Button>
          </form>
          <div className="mt-3"><ButtonLink to="/login" variant="ghost">Log in instead</ButtonLink></div>
        </Card>
      )}
      <div className="mt-6"><Notice>Search results never show the sender, the message, or any private details.</Notice></div>
    </div>
  );
}
