import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { packFor, type DomainPack, type PackView } from "@reeve/core/packs";
import { shortDate as enDate } from "@reeve/core/simview";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, type GenericOperationRecord, type Health, type LedgerView, type PreparedMessage, type RulebookRecord, type RunRecord } from "../api";
import { rupiah, toolWords } from "../studio/plain";
import { loadMinimarketSample } from "./sample";

/** The owner app is in English: "Nov 15". */
const shortDate = (date: string) => enDate(date, "en");
const longDate = (iso: string) => new Date(iso).toLocaleString("en-US", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** ?sample=minimarket shows the minimarket pack's real CreateOS run, read-only. */
const SAMPLE = new URLSearchParams(window.location.search).get("sample") === "minimarket";

/*
 * The owner's side of Reeve, built for a phone and installable as a PWA: what happened today,
 * what needs approval, how each room stands, and the signed track record.
 */

type Tab = "today" | "approvals" | "entities" | "ledger";

export function OwnerApp({ onStudio }: { onStudio: () => void }) {
  const [tab, setTab] = useState<Tab>("today");
  const [health, setHealth] = useState<Health | null>(null);
  const [record, setRecord] = useState<RulebookRecord | null>(null);
  const [run, setRun] = useState<RunRecord | null>(null);
  const [ledger, setLedger] = useState<LedgerView | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const [h, l, list] = await Promise.all([api.health(), api.ledger(), api.rulebooks()]);
    setHealth(h);
    setLedger(l);
    if (SAMPLE) {
      const sample = await loadMinimarketSample();
      setRecord(sample.record);
      setRun(sample.run);
      setLoaded(true);
      return;
    }
    const latest = list[0];
    if (latest) {
      const rb = await api.rulebook(latest.id);
      setRecord(rb);
      setRun(rb.lastRunId ? await api.run(rb.lastRunId) : null);
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    load().catch((e: unknown) => {
      setError(e instanceof Error ? e.message : String(e));
      setLoaded(true);
    });
  }, [load]);

  const events = run?.results?.simulation.events ?? [];
  // The domain pack decides the nouns, statuses and KPIs; the tabs stay the same for every business.
  const pack = useMemo(() => packFor(record?.rulebook, "en"), [record]);
  const days = useMemo(() => pack.days(events), [pack, events]);
  const firstMonth = days.filter((d) => d.slice(0, 7) === days[0]?.slice(0, 7));
  // Open on the KPI check day (the 15th) when the run has one, else the last day of the first month.
  const defaultDay = events.find((e) => e.type === "kpi_alert")?.date ?? firstMonth.at(-1) ?? null;
  const current = day ?? defaultDay;
  const view = useMemo(() => (current ? pack.view(events, current, record?.rulebook) : null), [pack, events, current, record]);
  const tabs: { key: Tab; label: string }[] = [
    { key: "today", label: "Today" },
    { key: "approvals", label: "Approvals" },
    { key: "entities", label: pack.entity.many },
    { key: "ledger", label: "Proof" },
  ];

  const guard = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const registerPasskey = () =>
    guard("passkey", async () => {
      const optionsJSON = await api.registerOptions();
      const response = await startRegistration({ optionsJSON: optionsJSON as never });
      await api.registerVerify(response);
      setHealth(await api.health());
    });

  const approve = () =>
    guard("approve", async () => {
      if (!record) return;
      const { options } = await api.approveOptions(record.id);
      const response = await startAuthentication({ optionsJSON: options as never });
      setRecord(await api.approveVerify(record.id, response));
      setLedger(await api.ledger());
    });

  const needsApproval = Boolean(record && run?.status === "done" && run.verdict?.status === "pass" && record.status !== "approved");
  const name = record?.rulebook.business_name ?? "Reeve";
  const pending = (needsApproval ? 1 : 0) + (view?.exceptions.length ?? 0);

  return (
    <div className="owner">
      <header className="owner__bar">
        <div className="owner__title">
          <span className="owner__brand">REEVE</span>
          <span className="owner__biz">{name}</span>
          <span className="owner__domain">{pack.domain}</span>
        </div>
        <button type="button" className="owner__switch" onClick={onStudio}>
          Studio
        </button>
      </header>

      {SAMPLE && (
        <p className="owner__sample">
          Sample business: a real trial run of the minimarket pack on CreateOS. View only; approvals happen in your own workspace.
        </p>
      )}

      {error && (
        <p className="owner__error" role="alert">
          {error}
        </p>
      )}

      <main className="owner__main">
        {!loaded && <p className="owner__empty">Loading your business…</p>}
        {loaded && !record && (
          <div className="owner__empty">
            <p>No rules yet.</p>
            <p>Describe your SOP in the studio and Reeve will turn it into rules.</p>
            <button type="button" className="o-btn" onClick={onStudio}>
              Open studio
            </button>
          </div>
        )}

        {loaded && record && tab === "today" && (
          <Today
            run={run}
            view={view}
            days={firstMonth}
            current={current}
            onDay={setDay}
            needsApproval={needsApproval}
            onApprovals={() => setTab("approvals")}
          />
        )}
        {loaded && record && tab === "approvals" && (
          <Approvals
            record={record}
            run={run}
            view={view}
            hasPasskey={Boolean(health?.passkeys)}
            needsApproval={needsApproval}
            busy={busy}
            sample={SAMPLE}
            onRegister={registerPasskey}
            onApprove={approve}
          />
        )}
        {loaded && record && tab === "entities" && <Entities pack={pack} view={view} days={firstMonth} current={current} onDay={setDay} />}
        {loaded && tab === "ledger" && <Ledger ledger={ledger} />}
      </main>

      <nav className="tabbar" aria-label="Owner app">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            className="tabbar__btn"
            aria-current={tab === t.key ? "page" : undefined}
            onClick={() => setTab(t.key)}
          >
            <TabIcon tab={t.key} />
            <span>{t.label}</span>
            {t.key === "approvals" && pending > 0 && <i className="tabbar__badge">{pending}</i>}
          </button>
        ))}
      </nav>
    </div>
  );
}

/* ---------------- Today ---------------- */
function Today(props: {
  run: RunRecord | null;
  view: PackView | null;
  days: string[];
  current: string | null;
  onDay: (d: string) => void;
  needsApproval: boolean;
  onApprovals: () => void;
}) {
  const { run, view, days, current, onDay, needsApproval, onApprovals } = props;
  if (!run?.results || !current || !view) {
    return (
      <div className="owner__empty">
        <p>No practice month yet.</p>
        <p>Run a trial in the studio and each day will show up here.</p>
      </div>
    );
  }
  const waiting = (needsApproval ? 1 : 0) + view.exceptions.length;

  return (
    <div className="o-stack">
      {waiting > 0 && (
        <button type="button" className="o-notice" onClick={onApprovals}>
          <b>{waiting} waiting for you</b>
          <span>{needsApproval ? "Your rules passed the Auditor check. Approve them to start running." : "Reeve flagged things it will not decide on its own."}</span>
        </button>
      )}

      <DayPicker days={days} current={current} onDay={onDay} />

      {view.kpis.map((k) => (
        <section className={`o-card o-kpi tone-${k.tone ?? "ok"}`} aria-label={k.label} key={k.id}>
          <span className="o-label">{k.label}</span>
          <span className="o-kpi__value">{k.display}</span>
          {k.target ? (
            <>
              <span className="o-kpi__of">
                {k.targetKind === "limit" ? `limit ${k.targetDisplay}` : `of ${k.targetDisplay} target`}
              </span>
              <span className="o-track">
                <span className="o-track__fill" style={{ transform: `scaleX(${Math.min(1, k.value / k.target).toFixed(3)})` }} />
              </span>
            </>
          ) : null}
          {k.note && <span className="o-kpi__note">{k.note}</span>}
        </section>
      ))}

      <div className="o-stats">
        {view.stats.map((st) => (
          <span key={st.label} className={st.tone ? `tone-${st.tone}` : undefined}>
            <b>{st.value}</b>
            {st.label}
          </span>
        ))}
      </div>

      <section className="o-card" aria-label="What Reeve did">
        <span className="o-label">What Reeve did, {shortDate(current)}</span>
        {view.lines.length ? (
          <ul className="o-list">
            {view.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        ) : (
          <p className="o-muted">Nothing needed doing.</p>
        )}
      </section>

      <p className="o-foot">Practice month from trial {run.id}, checked by the Auditor before anything runs for real.</p>
    </div>
  );
}

function DayPicker({ days, current, onDay }: { days: string[]; current: string; onDay: (d: string) => void }) {
  const i = days.indexOf(current);
  return (
    <div className="o-day" role="group" aria-label="Day">
      <button type="button" className="o-day__btn" disabled={i <= 0} onClick={() => onDay(days[i - 1]!)} aria-label="Previous day">
        ‹
      </button>
      <span className="o-day__label">
        <b>{shortDate(current)}</b>
        <span>practice day</span>
      </span>
      <button
        type="button"
        className="o-day__btn"
        disabled={i < 0 || i >= days.length - 1}
        onClick={() => onDay(days[i + 1]!)}
        aria-label="Next day"
      >
        ›
      </button>
    </div>
  );
}

/* ---------------- Approvals ---------------- */
function Approvals(props: {
  record: RulebookRecord;
  run: RunRecord | null;
  view: PackView | null;
  hasPasskey: boolean;
  needsApproval: boolean;
  busy: string | null;
  sample: boolean;
  onRegister: () => void;
  onApprove: () => void;
}) {
  const { record, run, view, hasPasskey, needsApproval, busy, sample, onRegister, onApprove } = props;
  const questions = record.rulebook.questions ?? [];
  const mutation = run?.results?.mutation;

  return (
    <div className="o-stack">
      {record.status === "approved" && record.approval ? (
        <section className="o-card o-done">
          <span className="o-label">All done</span>
          <h2 className="o-h">{record.rulebook.business_name} is running</h2>
          <p className="o-muted">
            Approved {longDate(record.approval.at)} with your fingerprint. Recorded in proof #{record.approval.ledgerSeq}.
          </p>
        </section>
      ) : needsApproval ? (
        <section className="o-card o-approve">
          <span className="o-label o-label--signal">Needs your approval</span>
          <h2 className="o-h">{record.rulebook.business_name} rules</h2>
          <p className="o-muted">
            {record.rulebook.cards.length} rules · Auditor {run?.verdict?.status === "pass" ? "PASSED" : "FAILED"}
            {mutation ? ` · ${mutation.killed} of ${mutation.total} planted mistakes caught` : ""}
          </p>
          <ul className="o-list o-list--checks">
            {record.rulebook.cards.slice(0, 4).map((c) => (
              <li key={c.id}>{c.title}</li>
            ))}
          </ul>
          {sample ? (
            <p className="o-muted">In your own workspace, this is where you approve with your fingerprint.</p>
          ) : !hasPasskey ? (
            <button type="button" className="o-btn" onClick={onRegister} disabled={busy !== null}>
              {busy === "passkey" ? "Waiting for your device…" : "Register your fingerprint first"}
            </button>
          ) : (
            <button type="button" className="o-btn" onClick={onApprove} disabled={busy !== null}>
              {busy === "approve" ? "Confirm on your device…" : "Approve with fingerprint"}
            </button>
          )}
          <p className="o-foot">
            You are approving exactly this audited trial: receipt {run?.receipt?.receipt_hash.slice(0, 12)}…
          </p>
        </section>
      ) : (
        <section className="o-card">
          <span className="o-label">Nothing to approve</span>
          <p className="o-muted">
            {run?.verdict?.status === "fail"
              ? "The Auditor stopped the last trial. The Builder has to fix it before it reaches you."
              : "Once the Auditor passes a trial, its rules show up here for you to approve."}
          </p>
        </section>
      )}

      {!sample && record.status === "approved" && record.rulebook.pack === "generic" && <LiveHeld record={record} hasPasskey={hasPasskey} />}
      {!sample && record.status === "approved" && <LiveMessages record={record} />}

      {view && view.exceptions.length > 0 && (
        <section className="o-card">
          <span className="o-label">{record.status === "approved" && record.rulebook.pack === "generic" ? "In the audited month" : "Flagged for you"}</span>
          <p className="o-muted">Cases outside the rules. Reeve does not decide these on its own.</p>
          <ul className="o-list">
            {view.exceptions.map((x) => (
              <li key={x.id} className="o-flag">
                <span className="o-flag__date">{shortDate(x.date)}</span>
                <span>{x.text}</span>
                <span className="o-flag__opts">
                  Options: {orWords(x.options)}
                  {x.needsPasskey ? " (needs fingerprint)" : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {questions.length > 0 && (
        <section className="o-card">
          <span className="o-label">Questions for you</span>
          <ul className="o-list">
            {questions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/* ---------------- Entities (rooms, SKUs, tickets...: named by the pack) ---------------- */
function Entities(props: { pack: DomainPack; view: PackView | null; days: string[]; current: string | null; onDay: (d: string) => void }) {
  const { pack, view, days, current, onDay } = props;
  const [open, setOpen] = useState<string | null>(null);
  if (!current || !view) return <p className="owner__empty">No practice month yet.</p>;
  const sel = view.entities.find((e) => e.id === open);
  const tone = (status: string) => pack.statuses[status]?.tone ?? "idle";
  const label = (status: string) => pack.statuses[status]?.label ?? status;
  const used = [...new Set(view.entities.map((e) => e.status))];
  return (
    <div className="o-stack">
      <DayPicker days={days} current={current} onDay={onDay} />
      <div className="o-ents" role="list">
        {view.entities.map((e) => (
          <button
            type="button"
            role="listitem"
            key={e.id}
            className={`o-ent tone-${tone(e.status)} ${open === e.id ? "is-open" : ""}`}
            onClick={() => setOpen(open === e.id ? null : e.id)}
            aria-label={`${pack.entity.one} ${e.label}: ${label(e.status)}`}
          >
            {e.label}
            {e.flags.length > 0 && <i className="o-ent__flag" aria-hidden="true" />}
          </button>
        ))}
      </div>
      {sel ? (
        <section className="o-card" aria-live="polite">
          <span className="o-label">
            {pack.entity.one} {sel.label}
          </span>
          <h2 className="o-h">{label(sel.status)}</h2>
          <p className="o-muted">{sel.detail}</p>
          {sel.flags.length > 0 && <p className="o-foot">{sel.flags.join(" · ")}</p>}
        </section>
      ) : (
        <p className="o-muted">Tap a {pack.entity.one.toLowerCase()} to see how it is doing.</p>
      )}
      <ul className="o-legend">
        {used.map((st) => (
          <li key={st}>
            <i className={`tone-${tone(st)}`} />
            {label(st)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------- Ledger ---------------- */
/* ---------------- Live run (Any SOP) ---------------- */
/** "A, B or C". */
const orWords = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} or ${xs.at(-1)}` : (xs[0] ?? ""));

/** A held action in plain words. */
const heldWords = (h: GenericOperationRecord["held"][number]) =>
  `${h.tool ? toolWords(h.tool) : "Action"} for ${h.key}${h.amount !== undefined ? `, about ${rupiah(h.amount)}` : ""}. Above your limit, send it?`;

/** Actions the approved rules held above your limit in the live run: send each with your fingerprint, or don't. */
function LiveHeld({ record, hasPasskey }: { record: RulebookRecord; hasPasskey: boolean }) {
  const [op, setOp] = useState<GenericOperationRecord | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    const list = await api.operations();
    setOp((list.find((o) => o.rulebookId === record.id && "kind" in o && o.kind === "generic") as GenericOperationRecord | undefined) ?? null);
  }, [record.id]);
  useEffect(() => {
    void reload();
  }, [reload]);
  if (!op) return null;
  const open = op.held.filter((h) => h.status === "open" && h.kind === "approval_request");
  // A message only prepared as a WhatsApp link was not sent by Reeve.
  const sent = op.sent.filter((a) => a.ok && a.via !== "whatsapp_link").length;
  const act = async (id: string, send: boolean) => {
    setBusy(id);
    setError(null);
    try {
      if (send) {
        const { options } = await api.heldApproveOptions(op.id, id);
        const response = await startAuthentication({ optionsJSON: options as never });
        setOp(await api.heldApproveVerify(op.id, id, response));
      } else setOp(await api.heldDecline(op.id, id));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="o-card">
      <span className="o-label">{open.length ? "Waiting for you" : "Running"}</span>
      <p className="o-muted">
        Running {op.clock ? `until ${shortDate(op.clock)}` : "since today"} · {sent} sent · {op.held.filter((h) => h.kind === "blocked").length} held by prohibition rules
      </p>
      {error && <p className="owner__error">{error}</p>}
      <ul className="o-list">
        {open.map((h) => (
          <li key={h.id} className="o-flag">
            <span className="o-flag__date">{shortDate(h.date)}</span>
            <span>{heldWords(h)}</span>
            <span className="o-actions">
              <button type="button" className="o-btn" disabled={busy !== null || !hasPasskey} onClick={() => void act(h.id, true)}>
                {busy === h.id ? "Confirm on your device…" : "Send with fingerprint"}
              </button>
              <button type="button" className="o-btn o-btn--ghost" disabled={busy !== null} onClick={() => void act(h.id, false)}>
                Do not send
              </button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const MESSAGE_KIND: Record<PreparedMessage["kind"], string> = { bill: "Bill", late_fee: "Late fee", reminder: "Reminder", notice: "Warning letter", purchase_order: "Purchase order" };

/**
 * Messages the Operator wrote for you to send from your own WhatsApp. Reeve sends nothing there: open the link, press send in
 * WhatsApp, then mark it. "Sent" is your word; Reeve cannot see WhatsApp.
 */
function LiveMessages({ record }: { record: RulebookRecord }) {
  const [messages, setMessages] = useState<{ opId: string; list: PreparedMessage[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void api
      .operations()
      .then((all) => {
        const op = all.find((o) => o.rulebookId === record.id);
        setMessages(op ? { opId: op.id, list: op.prepared ?? [] } : null);
      })
      .catch(() => setMessages(null));
  }, [record.id]);
  const waiting = messages?.list.filter((m) => m.status === "prepared") ?? [];
  if (!messages || waiting.length === 0) return null;
  const mark = async (m: PreparedMessage) => {
    setBusy(m.id);
    setError(null);
    try {
      const res = await api.markMessageSent(messages.opId, m.id);
      setMessages({ opId: messages.opId, list: res.operation.prepared ?? [] });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="o-card">
      <span className="o-label">Ready to send on WhatsApp</span>
      <p className="o-muted">Reeve does not send anything on WhatsApp. Open WhatsApp, press send yourself, then mark it as sent.</p>
      {error && <p className="owner__error">{error}</p>}
      <ul className="o-list">
        {waiting.map((m) => (
          <li key={m.id} className="o-flag">
            <span className="o-flag__date">{MESSAGE_KIND[m.kind]}</span>
            <span>{m.kind === "purchase_order" ? `${m.name} · ${m.room}` : `${m.room} · ${m.name}`}</span>
            <span className="o-preview">{m.text}</span>
            <span className="o-actions">
              <a className="o-btn" href={m.url} target="_blank" rel="noopener noreferrer">
                Open WhatsApp
              </a>
              <button type="button" className="o-btn o-btn--ghost" disabled={busy !== null} onClick={() => void mark(m)}>
                {busy === m.id ? "Marking…" : "Mark as sent"}
              </button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Ledger rows in short words for the pills (the owner studio's Proof screen has the long ones). */
const KIND: Record<string, string> = { receipt: "Trial", approval: "Approved", operation: "Running", anchor: "Sealed" };
const VERDICT: Record<string, string> = { pass: "Passed", fail: "Failed" };
function ledgerWord(e: LedgerView["entries"][number]): string {
  if (e.kind === "receipt" && typeof e.verdict === "string") return VERDICT[e.verdict] ?? e.verdict;
  if (e.kind === "anchor" && !e.tx) return "Local seal";
  return KIND[e.kind] ?? e.kind;
}
const stamp = (iso: string) => new Date(iso).toLocaleString("en-US", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function Ledger({ ledger }: { ledger: LedgerView | null }) {
  if (!ledger) return <p className="owner__empty">Loading proof…</p>;
  return (
    <div className="o-stack">
      <section className="o-card">
        <span className="o-label">Track record</span>
        <h2 className="o-h">{ledger.intact ? "All records intact" : "A record has changed"}</h2>
        <p className="o-muted">Every trial, approval and running day is recorded in a chain. Changing one record breaks every record after it.</p>
      </section>
      <ul className="o-ledger">
        {[...ledger.entries].reverse().slice(0, 20).map((e) => (
          <li key={e.seq} className={`o-ledger__row is-${e.kind}`}>
            <span className="o-ledger__node" aria-hidden="true" />
            <span className="o-ledger__seq">#{e.seq}</span>
            <span className="o-ledger__kind">{ledgerWord(e)}</span>
            <span className="o-ledger__at">{stamp(e.at)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TabIcon({ tab }: { tab: Tab }) {
  const paths: Record<Tab, string> = {
    today: "M4 5h16v14H4z M4 9h16 M8 3v4 M16 3v4",
    approvals: "M7 11V8a5 5 0 0 1 10 0v3 M5 11h14v9H5z M12 15v2",
    entities: "M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z",
    ledger: "M6 4h12v16H6z M9 8h6 M9 12h6 M9 16h4",
  };
  return (
    <svg className="tabbar__icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={paths[tab]} />
    </svg>
  );
}
