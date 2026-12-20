// "Discover SOPs" (route: temukan): the owner has no written SOP. Reeve reads the WhatsApp chat export and the
// payments sheet, proposes rules with a confidence and the line it learned from, shows where the
// rules would have acted differently from the owner, and the owner taps Yes/No on each one.
// Every tap is a receipt and a Meko trace. Signed-in only.
import { useState } from "react";
import "../explain/explain.css";
import "./temukan.css";
import "../kendali/kendali.css";

interface Cite {
  ref: string;
  text: string;
}
interface Candidate {
  id: string;
  kind: "card" | "exception";
  title: string;
  confidence: number;
  evidence: string;
  cites: Cite[];
}
interface Diff {
  month: string;
  subject: string;
  room: string;
  what: "reminder" | "fee" | "notice";
  rule: string;
  owner: string;
  cites: Cite[];
}
interface Replay {
  bills: number;
  agree: number;
  rate: number;
  diffs: Diff[];
}
interface State {
  id: string;
  business: string;
  stats: { chat_lines: number; payment_rows: number; tenants: number; months: string[] };
  candidates: Candidate[];
  replay: Replay;
  answers: Record<string, { yes: boolean; receipt: string }>;
  receipts: { mine: string; replay: string };
}
interface Result {
  mode: "aktif" | "belajar";
  confirmed: string[];
  rulebook?: { cards: { id: string; title: string }[] };
  replay?: Replay;
  audit?: { status: string; cases: number; killed: number; total: number };
  exceptions: string[];
  receipt: string;
  message: string;
}

const API = "/api/meko/owner/discovery";
const MIN = 3;
const WHAT: Record<Diff["what"], string> = { reminder: "Reminder", fee: "Late fee", notice: "Warning letter" };
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const month = (ym: string) => `${MONTH[Number(ym.slice(5, 7)) - 1] ?? ym} ${ym.slice(0, 4)}`;
const jejak = (r: string) => `/?view=jejak&receipt=${r}`;

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, { method: body === undefined ? "GET" : "POST", credentials: "include", headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `Failed (${res.status})`);
  return json;
}

async function sheetRows(file: File): Promise<{ csv?: string; rows?: Record<string, unknown>[] }> {
  if (/\.csv$/i.test(file.name) || file.type === "text/csv") return { csv: await file.text() };
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const sheet = wb.SheetNames[0] ? wb.Sheets[wb.SheetNames[0]] : undefined;
  if (!sheet) throw new Error("This Excel file is empty.");
  return { rows: XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { raw: true }) };
}

export function TemukanPage() {
  const [chat, setChat] = useState<{ name: string; text: string } | null>(null);
  const [pay, setPay] = useState<{ name: string; csv?: string; rows?: Record<string, unknown>[] } | null>(null);
  const [business, setBusiness] = useState("Kos Melati");
  const [st, setSt] = useState<State | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const useSample = () =>
    run("sample", async () => {
      const s = await call<{ business: string; chat: string; payments: string }>("/sample");
      setChat({ name: "Chat WhatsApp Kos Melati.txt (sample)", text: s.chat });
      setPay({ name: "pembayaran-kos-melati.csv (sample)", csv: s.payments });
      setBusiness(s.business);
    });

  const start = () =>
    run("start", async () => {
      if (!chat || !pay) throw new Error("Choose the WhatsApp chat and the payment data first.");
      setSt(await call<State>("", { chat: chat.text, payments_csv: pay.csv, payments_rows: pay.rows, business }));
      setResult(null);
      window.scrollTo({ top: 0 });
    });

  const answer = (c: Candidate, yes: boolean) =>
    run(c.id, async () => {
      if (!st) return;
      const r = await call<{ receipt: string; answers: State["answers"] }>(`/${st.id}/answer`, { candidate: c.id, yes });
      setSt({ ...st, answers: r.answers });
    });

  const finish = () =>
    run("finish", async () => {
      if (!st) return;
      setResult(await call<Result>(`/${st.id}/finish`, {}));
      window.scrollTo({ top: 0 });
    });

  const confirmedRules = st ? st.candidates.filter((c) => c.kind === "card" && st.answers[c.id]?.yes).length : 0;
  const answered = st ? Object.keys(st.answers).length : 0;

  return (
    <div className="jejak temukan">
      <header className="jejak-head">
        <a className="jejak-brand" href="/?view=studio">
          Reeve
        </a>
        <nav className="kd-nav">
          <a className="jejak-report" href="/?view=kendali">
            Control
          </a>
          <a className="jejak-report" href="/?view=jejak">
            Decision trail
          </a>
        </nav>
      </header>
      <main>
        <h1>Discover your SOPs from your habits</h1>
        <p className="jejak-sub">No written SOP yet? Reeve reads your WhatsApp chat and payment records, then proposes rules. You only answer Yes or No.</p>
        {error && <p className="jejak-verdict bad">{error}</p>}

        {result ? (
          <Done result={result} onAgain={() => (setResult(null), setSt(null))} />
        ) : !st ? (
          <section className="tm-input">
            <div className="jejak-group">
              <label className="tm-file">
                <span className="tm-file-label">1. WhatsApp chat</span>
                <span className="tm-file-hint">{chat ? chat.name : "WhatsApp > group/chat > Export chat > Without media (.txt)"}</span>
                <input type="file" accept=".txt,text/plain" onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void f.text().then((text) => setChat({ name: f.name, text }));
                }} />
              </label>
              <label className="tm-file">
                <span className="tm-file-label">2. Payment data</span>
                <span className="tm-file-hint">{pay ? pay.name : "Excel or CSV: date, room, name, type, amount, lease start"}</span>
                <input type="file" accept=".csv,.xlsx,.xls,text/csv" onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void run("sheet", async () => setPay({ name: f.name, ...(await sheetRows(f)) }));
                }} />
              </label>
              <label className="tm-file">
                <span className="tm-file-label">Business name</span>
                <input className="tm-text" value={business} onChange={(e) => setBusiness(e.target.value)} maxLength={80} />
              </label>
            </div>
            <p className="tm-note">Tenant names are replaced by codes (K01, K02, …) before saving. Rules are found by code, not by AI, so your history is never sent to a language model.</p>
            <div className="tm-actions">
              <button type="button" className="tm-primary" disabled={!chat || !pay || !!busy} onClick={start}>
                {busy === "start" ? "Reading history…" : "Find the rules"}
              </button>
              <button type="button" className="tm-secondary" disabled={!!busy} onClick={useSample}>
                Use the Kos Melati sample
              </button>
            </div>
            <TenantLink />
            <ShareRapor />
          </section>
        ) : (
          <>
            <p className="tm-stats">
              {st.stats.chat_lines} messages · {st.stats.payment_rows} payments · {st.stats.tenants} rooms · {st.stats.months.map(month).join(", ")}
            </p>
            <h2>Proposed rules</h2>
            <ul className="tm-cards">
              {st.candidates.map((c) => {
                const a = st.answers[c.id];
                return (
                  <li key={c.id} className={`tm-card${a ? (a.yes ? " yes" : " no") : ""}`}>
                    <div className="tm-card-head">
                      <span className="tm-id">{c.kind === "exception" ? "Exception" : c.id}</span>
                      <span className="tm-conf" aria-label={`Confidence ${Math.round(c.confidence * 100)}%`}>
                        <span className="tm-bar">
                          <span style={{ width: `${Math.round(c.confidence * 100)}%` }} />
                        </span>
                        {Math.round(c.confidence * 100)}%
                      </span>
                    </div>
                    <p className="tm-title">{c.title}</p>
                    <p className="tm-evidence">{c.evidence}</p>
                    {c.cites.map((x) => (
                      <blockquote key={x.ref} className="tm-cite">
                        <span className="tm-ref">{x.ref.replace("chat:", "chat line ").replace("bayar:", "payment line ")}</span>
                        {x.text}
                      </blockquote>
                    ))}
                    {a ? (
                      <p className="tm-answered">
                        {a.yes ? "Approved" : "Rejected"} ·{" "}
                        <a href={jejak(a.receipt)} target="_blank" rel="noreferrer">
                          see proof
                        </a>
                      </p>
                    ) : (
                      <div className="tm-yesno">
                        <button type="button" className="tm-yes" disabled={!!busy} onClick={() => answer(c, true)}>
                          Yes, correct
                        </button>
                        <button type="button" className="tm-no" disabled={!!busy} onClick={() => answer(c, false)}>
                          No
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            <h2>If these rules had been used in past months</h2>
            <p className="jejak-why">
              The rules match what you did in <b>{st.replay.agree}</b> of {st.replay.bills} bills. {st.replay.diffs.length ? "Where they differ:" : "Nothing differs."}
            </p>
            {st.replay.diffs.length > 0 && <Diffs diffs={st.replay.diffs} />}
            <p className="tm-note">
              This proposal and replay are recorded as a trail: <a href={jejak(st.receipts.mine)}>Builder</a> · <a href={jejak(st.receipts.replay)}>Auditor</a>
            </p>

            <div className="tm-finish">
              <p>
                {answered}/{st.candidates.length} answered · {confirmedRules} rules approved{confirmedRules < MIN ? ` (at least ${MIN} so Reeve can run on its own)` : ""}
              </p>
              <button type="button" className="tm-primary" disabled={!!busy || answered === 0} onClick={finish}>
                {busy === "finish" ? "Testing rules…" : "Done, test the rules"}
              </button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function Diffs({ diffs }: { diffs: Diff[] }) {
  return (
    <ul className="tm-diffs">
      {diffs.map((d, i) => (
        <li key={i}>
          <p className="tm-diff-head">
            {month(d.month)} · room {d.room} ({d.subject}) · {WHAT[d.what]}
          </p>
          <p>
            Rule: {d.rule}. You: {d.owner}.
          </p>
          {d.cites.map((x) => (
            <blockquote key={x.ref} className="tm-cite">
              <span className="tm-ref">{x.ref}</span>
              {x.text}
            </blockquote>
          ))}
        </li>
      ))}
    </ul>
  );
}

function Done({ result, onAgain }: { result: Result; onAgain: () => void }) {
  const ok = result.mode === "aktif";
  return (
    <section>
      <p className={`jejak-verdict ${ok ? "ok" : "bad"}`}>{result.message}</p>
      {ok && result.rulebook && (
        <>
          <h2>Your SOP</h2>
          <ul className="tm-rules">
            {result.rulebook.cards.map((c) => (
              <li key={c.id}>
                <span className="tm-id">{c.id}</span> {c.title}
              </li>
            ))}
          </ul>
          {result.audit && (
            <p className="jejak-why">
              The Auditor wrote {result.audit.cases} test cases from these rules and planted {result.audit.total} deliberate flaws: {result.audit.killed} caught.
            </p>
          )}
          {result.replay && (
            <p className="jejak-why">
              With only the rules you approved, the result matches what you did in {result.replay.agree} of {result.replay.bills} bills.
            </p>
          )}
        </>
      )}
      {!ok && (
        <p className="jejak-why">
          Reeve does not bill or send anything on its own. You can <a href="/?view=studio">start from a sample SOP</a> and change it, or upload a longer history.
        </p>
      )}
      <div className="tm-actions">
        <a className="tm-primary" href={jejak(result.receipt)}>
          See the decision trail
        </a>
        <button type="button" className="tm-secondary" onClick={onAgain}>
          Start again with other files
        </button>
      </div>
    </section>
  );
}

/** "Why was I fined?": link one tenant's Telegram, or send the traced answer by wa.me yourself. */
function TenantLink() {
  const [subject, setSubject] = useState("K05");
  const [out, setOut] = useState<{ url?: string | null; code?: string; wa?: string; text?: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const post = async <T,>(path: string, body: unknown) => {
    const res = await fetch(`/api/meko/owner${path}`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw new Error(j.error ?? `Failed (${res.status})`);
    return j;
  };
  const go = (fn: () => Promise<void>) => {
    setErr(null);
    fn().catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
  };
  return (
    <section className="tm-tenant">
      <h2>A tenant asks "why was I fined?"</h2>
      <p className="tm-note">The answer comes from the decision trail and the ledger, with a proof link. Reeve does not send WhatsApp on its own: you open the wa.me link and send it yourself.</p>
      <div className="tm-actions">
        <input className="tm-text" value={subject} onChange={(e) => setSubject(e.target.value.toUpperCase())} maxLength={4} aria-label="Tenant code" />
        <button type="button" className="tm-secondary" onClick={() => go(async () => setOut(await post<{ url: string | null; code: string }>("/telegram/link", { subject })))}>
          Telegram link
        </button>
        <button type="button" className="tm-secondary" onClick={() => go(async () => {
          const a = await post<{ wa_me: string; text: string }>("/explain/whatsapp", { subject, question: "Kenapa saya didenda?" });
          setOut({ wa: a.wa_me, text: a.text });
        })}>
          Answer by WhatsApp
        </button>
      </div>
      {err && <p className="jejak-verdict bad">{err}</p>}
      {out?.code && (
        <p className="tm-note">
          {out.url ? <a href={out.url}>{out.url}</a> : <>Send <code>/start {out.code}</code> to the boarding house's Telegram bot.</>} Valid for 24 hours, single use.
        </p>
      )}
      {out?.wa && (
        <>
          <blockquote className="tm-cite">{out.text}</blockquote>
          <div className="tm-actions">
            <a className="tm-primary" href={out.wa} target="_blank" rel="noreferrer">
              Open WhatsApp
            </a>
          </div>
        </>
      )}
    </section>
  );
}

interface Share {
  subject: string;
  created_at: string;
  active: boolean;
  receipt: string;
}

/** Business Report share links: metrics only, revocable; whether a link works is read from the ledger. */
function ShareRapor() {
  const [label, setLabel] = useState("");
  const [shares, setShares] = useState<Share[] | null>(null);
  const [made, setMade] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const req = async <T,>(path: string, body?: unknown) => {
    const res = await fetch(`/api/meko/owner/rapor${path}`, { method: body === undefined ? "GET" : "POST", credentials: "include", headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw new Error(j.error ?? `Failed (${res.status})`);
    return j;
  };
  const refresh = async () => setShares((await req<{ shares: Share[] }>("/shares")).shares);
  const go = (fn: () => Promise<void>) => {
    setErr(null);
    fn().catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
  };
  return (
    <section className="tm-tenant">
      <h2>Share the Business Report</h2>
      <p className="tm-note">The link holds numbers only, with no tenant names or chat content. The recipient can recompute the proof in their browser. You can revoke it at any time.</p>
      <div className="tm-actions">
        <input className="tm-text tm-wide" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder="Who is it for (e.g. a bank)" aria-label="Who is it for" />
        <button type="button" className="tm-secondary" onClick={() => go(async () => {
          const s = await req<{ url: string }>("/share", { label: label || undefined });
          setMade(s.url);
          await refresh();
        })}>
          Create link
        </button>
        <button type="button" className="tm-secondary" onClick={() => go(refresh)}>
          View links
        </button>
      </div>
      {err && <p className="jejak-verdict bad">{err}</p>}
      {made && (
        <p className="tm-note">
          New link (save it now, it is not shown again): <a href={made}>{made}</a>
        </p>
      )}
      {shares && (
        <ul className="tm-rules">
          {shares.length === 0 && <li>No links yet.</li>}
          {shares.map((s) => (
            <li key={s.subject}>
              {new Date(s.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })} · {s.active ? "active" : "revoked"} · <a href={`/?view=jejak&receipt=${s.receipt}`}>proof</a>{" "}
              {s.active && (
                <button type="button" className="tm-no" onClick={() => go(async () => {
                  await req("/revoke", { subject: s.subject });
                  await refresh();
                })}>
                  Revoke
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
