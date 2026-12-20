// "Kendali": the owner's review queue (approve, edit or reject each draft with one tap) and the
// autonomy ladder (which kinds of work Reeve may do alone, and when it earns the right to ask for
// more). Every tap is a traced owner decision with a receipt. Signed-in only.
import { useCallback, useEffect, useState } from "react";
import "../explain/explain.css";
import "../discovery/temukan.css";
import "./kendali.css";
import { DigestSection, OutboxSection } from "./Tenang";

interface Hit {
  rule: string;
  message: string;
}
interface Item {
  id: string;
  step: string;
  step_title: string;
  action_class: string;
  kind: "draft" | "escalation" | "contract" | "action";
  subject: string;
  text: string;
  status: "pending" | "approved" | "rejected" | "edited";
  receipt: string;
  hits?: Hit[];
  decision_receipt?: string;
}
type Level = "ask" | "ask_if_unusual" | "auto_digest" | "auto";
interface Cls {
  cls: string;
  label: string;
  level: Level;
  max_level: Level;
  locked: boolean;
  promote_after: number | null;
  evidence: { clean: number; bad: number; receipts: string[] };
  proposal: { question: string; from: Level; to: Level } | null;
  needs: number | null;
}

interface Replay {
  bills: number;
  before: { waived: number; diffs: number };
  after: { waived: number; diffs: number };
  new_diffs: number;
}
interface Amendment {
  id: string;
  rule_id: string;
  status: "pending" | "approved" | "rejected";
  path: "cloud" | "local";
  decision_receipt?: string;
  shortfall: { count: number; label: string };
  diff: { before: string[]; after: string[]; summary: string; notes: string[] };
  audit: { status: string; killed: number; total: number; cases: number };
  evidence: string[];
  receipts: { propose: string; audit: string };
  improvement: { improved: boolean; summary: string; replay: Replay | null; search: { query: string; before: number; after: { hits: number; new: number } | null } } | null;
}
interface AmendList {
  enabled: boolean;
  items: Amendment[];
  pending: number;
  threshold: number;
}

const API = "/api/meko/owner";
const LEVELS: Level[] = ["ask", "ask_if_unusual", "auto_digest", "auto"];
const LEVEL_NAME: Record<Level, string> = {
  ask: "Ask first",
  ask_if_unusual: "Ask if unusual",
  auto_digest: "Run alone + daily digest",
  auto: "Run alone",
};
const KIND: Record<Item["kind"], string> = { draft: "Text draft", escalation: "Needs your decision", contract: "Contract", action: "Action" };
const STATUS: Record<Item["status"], string> = { pending: "Waiting", approved: "Approved", rejected: "Rejected", edited: "Approved with changes" };
const jejak = (r: string) => `/?view=jejak&receipt=${r}`;

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, { method: body === undefined ? "GET" : "POST", credentials: "include", headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string; hits?: Hit[] };
  if (!res.ok) throw new Error(`${json.error ?? `Failed (${res.status})`}${json.hits?.length ? `: ${json.hits.map((h) => h.message).join(" ")}` : ""}`);
  return json;
}

export function KendaliPage() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [classes, setClasses] = useState<Cls[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [amend, setAmend] = useState<AmendList | null>(null);

  const load = useCallback(async () => {
    try {
      const [r, a, m] = await Promise.all([call<{ items: Item[] }>("/review"), call<{ classes: Cls[] }>("/autonomy"), call<AmendList>("/amendments").catch(() => null)]);
      setItems(r.items);
      setClasses(a.classes);
      setAmend(m);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const pending = items?.filter((i) => i.status === "pending") ?? [];
  const done = items?.filter((i) => i.status !== "pending") ?? [];

  return (
    <div className="jejak temukan kendali">
      <header className="jejak-head">
        <a className="jejak-brand" href="/?view=studio">
          Reeve
        </a>
        <nav className="kd-nav">
          <a className="jejak-report" href="/?view=temukan">
            Discover SOPs
          </a>
          <a className="jejak-report" href="/?view=jejak">
            Decision trail
          </a>
        </nav>
      </header>
      <main>
        <h1>Control</h1>
        <p className="jejak-sub">Review drafts before they go out, and set how far Reeve may act on its own. Every tap is recorded as proof.</p>
        {error && <p className="jejak-verdict bad">{error}</p>}

        <DigestSection />
        <OutboxSection />

        <h2>Review queue</h2>
        {!items ? (
          <p className="tm-note">Loading…</p>
        ) : pending.length === 0 ? (
          <p className="jejak-why">Nothing is waiting. You have decided every draft.</p>
        ) : (
          <ul className="tm-cards kd-queue">
            {pending.map((i) => (
              <ReviewCard key={i.id} item={i} />
            ))}
          </ul>
        )}
        {done.length > 0 && (
          <details className="kd-done">
            <summary>Already decided ({done.length})</summary>
            <ul className="tm-cards">
              {done.map((i) => (
                <li key={i.id} className={`tm-card ${i.status === "rejected" ? "no" : "yes"}`}>
                  <p className="tm-id">{i.step_title}</p>
                  <p className="tm-title">{i.subject}</p>
                  <p className="tm-answered">
                    {STATUS[i.status]} · <a href={jejak(i.decision_receipt ?? i.receipt)}>{i.decision_receipt ? "view proof" : "view draft trail"}</a>
                  </p>
                </li>
              ))}
            </ul>
          </details>
        )}

        {amend?.enabled && <Amendments data={amend} onDone={load} />}

        <h2>Autonomy ladder</h2>
        <p className="jejak-why">Every kind of work starts at “Ask first”. Reeve may ask to move up only after enough clean proof, and you can always lower it again.</p>
        {!classes ? (
          <p className="tm-note">Loading…</p>
        ) : (
          <ul className="tm-cards kd-ladder">
            {classes.map((c) => (
              <ClassCard key={c.cls} c={c} onDone={load} />
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}

function Amendments({ data, onDone }: { data: AmendList; onDone: () => Promise<void> }) {
  const open = data.items.filter((a) => a.status === "pending");
  const done = data.items.filter((a) => a.status !== "pending");
  return (
    <>
      <h2>Proposed SOP changes</h2>
      <p className="jejak-why">If you give the same permission again and again (at least {data.threshold} times), Reeve proposes changing the rule. The Auditor tests every proposal first. Nothing changes until you approve.</p>
      {open.length === 0 ? (
        <p className="tm-note">No proposals yet. Reeve only proposes after {data.threshold} identical permissions.</p>
      ) : (
        <ul className="tm-cards kd-queue">
          {open.map((a) => (
            <AmendCard key={a.id} a={a} onDone={onDone} />
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <details className="kd-done">
          <summary>Proposals already decided ({done.length})</summary>
          <ul className="tm-cards">
            {done.map((a) => (
              <AmendCard key={a.id} a={a} onDone={onDone} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function AmendCard({ a, onDone }: { a: Amendment; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ receipt: string; approved: boolean } | null>(null);
  const imp = a.improvement;
  const rp = imp?.replay;

  const decide = async (action: "approve" | "reject") => {
    setBusy(true);
    setError(null);
    try {
      const r = await call<{ receipt: string }>(`/amendments/${a.id}/${action}`, {});
      setSaved({ receipt: r.receipt, approved: action === "approve" });
      await onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const status = saved ? (saved.approved ? "approved" : "rejected") : a.status;
  const receipt = saved?.receipt ?? a.decision_receipt;
  return (
    <li className={`tm-card kd-card${status === "approved" ? " yes" : status === "rejected" ? " no" : ""}`}>
      <div className="tm-card-head">
        <span className="tm-id">Rule {a.rule_id}</span>
        <span>{status === "pending" ? "Waiting for you" : status === "approved" ? "Approved" : "Rejected"}</span>
      </div>
      <p className="tm-title">
        {a.shortfall.count} {a.shortfall.label.replace("izin telat", "izin pemilik untuk aturan denda, telat")}
      </p>
      <p className="tm-evidence kd-rcpts">
        Permission proof:
        {a.evidence.map((r, i) => (
          <a key={r} href={jejak(r)} target="_blank" rel="noreferrer" className="kd-rcpt" aria-label={`Permission proof ${i + 1}`}>
            {i + 1}
          </a>
        ))}
      </p>
      <div className="kd-diff">
        <div>
          <p className="kd-diff-h">Now</p>
          {a.diff.before.map((l) => (
            <p key={l} className="kd-diff-l before">
              {l}
            </p>
          ))}
        </div>
        <div>
          <p className="kd-diff-h">Proposed</p>
          {a.diff.after.map((l) => (
            <p key={l} className="kd-diff-l after">
              {l}
            </p>
          ))}
        </div>
      </div>
      <p className="kd-line">{a.diff.summary}</p>
      {a.diff.notes.map((n) => (
        <p key={n} className="tm-note">
          {n}
        </p>
      ))}
      <p className="kd-line">
        <b>Auditor test:</b> {a.audit.killed}/{a.audit.total} defects caught · <a href={jejak(a.receipts.audit)} target="_blank" rel="noreferrer">view test proof</a>
      </p>
      {imp && (
        <p className="kd-line">
          <b>Impact{rp ? `: ${rp.before.waived} → ${rp.after.waived} bills need permission` : ""}.</b> {imp.summary}
          {imp.search.after ? ` Similar permission records in Meko memory: ${imp.search.before} when proposed, ${imp.search.after.new} new since approval.` : ` Similar permission records in Meko memory now: ${imp.search.before}.`}
        </p>
      )}
      {a.path === "cloud" && <p className="tm-note">This pattern was found through Meko Cloud.</p>}
      {error && <p className="jejak-verdict bad">{error}</p>}
      {status === "pending" ? (
        <>
          <p className="tm-note">Approving only saves a new version of the SOP. No message is sent and no bill is changed.</p>
          <div className="tm-yesno">
            <button type="button" className="tm-yes" disabled={busy} onClick={() => decide("approve")}>
              Approve
            </button>
            <button type="button" className="tm-no" disabled={busy} onClick={() => decide("reject")}>
              Reject
            </button>
          </div>
        </>
      ) : (
        <p className="tm-answered kd-saved">
          {status === "approved" ? "New SOP version saved." : "SOP unchanged."} {receipt && <a href={jejak(receipt)}>view proof</a>}
        </p>
      )}
    </li>
  );
}

function ReviewCard({ item }: { item: Item }) {
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(item.text);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ receipt: string; status: Item["status"] } | null>(null);

  const decide = async (action: "approve" | "reject" | "edit") => {
    setBusy(true);
    setError(null);
    try {
      const r = await call<{ receipt: string; item: Item }>(`/review/${item.id}`, action === "edit" ? { action, text } : { action });
      setSaved({ receipt: r.receipt, status: r.item.status });
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className={`tm-card kd-card${saved ? (saved.status === "rejected" ? " no" : " yes") : ""}`}>
      <div className="tm-card-head">
        <span className="tm-id">{KIND[item.kind]}</span>
        <span>{item.step_title}</span>
      </div>
      <p className="tm-title">{item.subject}</p>
      {editing ? (
        <textarea className="kd-text" value={text} onChange={(e) => setText(e.target.value)} rows={7} maxLength={3000} aria-label="Edit draft text" />
      ) : (
        <p className="kd-draft">{saved && saved.status === "edited" ? text : item.text}</p>
      )}
      {!!item.hits?.length && (
        <ul className="kd-hits">
          {item.hits.map((h) => (
            <li key={h.rule}>
              <b>{h.rule}</b> {h.message}
            </li>
          ))}
        </ul>
      )}
      {error && <p className="jejak-verdict bad">{error}</p>}
      {saved ? (
        <p className="tm-answered kd-saved">
          Recorded · {STATUS[saved.status]} ·{" "}
          <a href={jejak(saved.receipt)}>view proof</a>
          <br />
          No message has been sent yet; sending through the connector happens on the next run.
        </p>
      ) : editing ? (
        <div className="tm-yesno">
          <button type="button" className="tm-yes" disabled={busy || !text.trim()} onClick={() => decide("edit")}>
            Save
          </button>
          <button type="button" className="tm-no" disabled={busy} onClick={() => (setEditing(false), setText(item.text), setError(null))}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="tm-yesno kd-three">
          <button type="button" className="tm-yes" disabled={busy} onClick={() => decide("approve")}>
            Approve
          </button>
          <button type="button" className="tm-secondary" disabled={busy} onClick={() => setEditing(true)}>
            Edit
          </button>
          <button type="button" className="tm-no" disabled={busy} onClick={() => decide("reject")}>
            Reject
          </button>
        </div>
      )}
    </li>
  );
}

function ClassCard({ c, onDone }: { c: Cls; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const max = LEVELS.indexOf(c.max_level);
  const cur = LEVELS.indexOf(c.level);

  const act = async (path: "promote" | "demote") => {
    setBusy(true);
    setError(null);
    try {
      await call(`/autonomy/${path}`, { cls: c.cls });
      setSaved(path === "promote" ? "Level raised" : "Level lowered");
      await onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="tm-card kd-class">
      <div className="tm-card-head">
        <span className="tm-id">{c.label}</span>
        <span>{LEVEL_NAME[c.level]}</span>
      </div>
      {c.locked ? (
        <p className="tm-evidence kd-locked">Always ask the owner. This kind never runs on its own.</p>
      ) : (
        <>
          <ol className="kd-steps" aria-label="Autonomy ladder">
            {LEVELS.map((l, i) => (
              <li key={l} className={`${i <= cur ? "on" : ""}${i === cur ? " now" : ""}${i > max ? " off" : ""}`}>
                <span className="kd-dot" />
                <span className="kd-step-name">{LEVEL_NAME[l]}</span>
              </li>
            ))}
          </ol>
          <p className="tm-evidence">
            {c.evidence.clean} of {c.promote_after ?? "?"} clean, {c.evidence.bad} problems
          </p>
          {c.evidence.receipts.length > 0 && (
            <p className="tm-evidence kd-rcpts">
              Proof:
              {c.evidence.receipts.map((r, i) => (
                <a key={r} href={jejak(r)} target="_blank" rel="noreferrer" className="kd-rcpt">
                  {i + 1}
                </a>
              ))}
            </p>
          )}
          {c.proposal ? (
            <div className="kd-proposal">
              <p>{c.proposal.question}</p>
              <p className="tm-note">Move up to: {LEVEL_NAME[c.proposal.to]}</p>
            </div>
          ) : cur >= max ? (
            <p className="tm-note">Already at the highest level for this kind.</p>
          ) : c.evidence.bad > 0 ? (
            <p className="tm-note">There have been {c.evidence.bad} problems since the last change. Reeve is waiting for new clean proof.</p>
          ) : (
            <p className="tm-note">{c.needs} more clean runs needed before Reeve may ask.</p>
          )}
        </>
      )}
      {error && <p className="jejak-verdict bad">{error}</p>}
      {saved && <p className="tm-answered kd-saved">{saved}. Recorded in the decision trail.</p>}
      <div className="tm-yesno">
        {c.proposal && (
          <button type="button" className="tm-yes" disabled={busy} onClick={() => act("promote")}>
            Agree, raise it
          </button>
        )}
        {c.level !== "ask" && (
          <button type="button" className="tm-secondary" disabled={busy} onClick={() => act("demote")}>
            Lower it
          </button>
        )}
      </div>
    </li>
  );
}
