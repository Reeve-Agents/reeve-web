import {
  ArrowUp,
  BedDouble,
  CircleUserRound,
  CodeXml,
  FileSpreadsheet,
  FlaskConical,
  ListChecks,
  MessageCircle,
  Mic,
  Paperclip,
  Play,
  Plug,
  ScanFace,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Square,
  Store,
  TriangleAlert,
  Upload,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, type PackId } from "../api";
import { DATA_ACCEPT, SOP_ACCEPT, sopTextFromFile } from "../lib/extract";
import { useVoice } from "../lib/useVoice";
import { CostPanel } from "./Cost";
import { plainRule, toolWords, type PlainRule } from "./plain";
import { ApproveScreen, ProofScreen, TestScreen, summaryOf } from "./Steps";
import { RunScreen } from "./Run";
import {
  Banner,
  Bubble,
  Button,
  Group,
  Progress,
  Row,
  RuleBlock,
  Screen,
  Sheet,
  useWide,
  type Tone,
} from "./ui";
import { businessName, type Go, type ScreenProps } from "./nav";
import { packOf, useStudio, type StepId, type Studio } from "./useStudio";
import "./studio.css";

export const STEP: Record<
  StepId,
  { title: string; short: string; icon: LucideIcon; tone: Tone }
> = {
  tell: {
    title: "Tell us about your business",
    short: "Tell",
    icon: MessageCircle,
    tone: "blue",
  },
  rules: {
    title: "Check the rules",
    short: "Rules",
    icon: ListChecks,
    tone: "violet",
  },
  test: {
    title: "Test for a month",
    short: "Test",
    icon: FlaskConical,
    tone: "teal",
  },
  approve: {
    title: "Approve",
    short: "Approve",
    icon: ScanFace,
    tone: "green",
  },
  run: { title: "Run", short: "Run", icon: Play, tone: "lime" },
  proof: { title: "Proof", short: "Proof", icon: ShieldCheck, tone: "plain" },
};

const PACK: Record<PackId, { label: string; icon: LucideIcon; who: string }> = {
  "rent-collection": {
    label: "Rooms / rentals",
    icon: BedDouble,
    who: "tenants",
  },
  minimarket: { label: "Shop / minimarket", icon: Store, who: "items" },
  generic: { label: "Other business", icon: Sparkles, who: "customers" },
};

/** The owner studio: an iOS-style checklist of six steps, one task per screen. */
export function OwnerStudio() {
  const s = useStudio();
  const wide = useWide();
  const [screen, setScreen] = useState<StepId | "home">(
    () =>
      (new URLSearchParams(window.location.search).get(
        "step",
      ) as StepId | null) ?? "home",
  );

  useEffect(() => {
    const pop = (e: PopStateEvent) =>
      setScreen((e.state as { step?: StepId } | null)?.step ?? "home");
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);

  const go: Go = useCallback((next) => {
    const url = new URL(window.location.href);
    if (next === "home") url.searchParams.delete("step");
    else url.searchParams.set("step", next);
    window.history.pushState(
      { step: next === "home" ? undefined : next },
      "",
      url,
    );
    setScreen(next);
    window.scrollTo({ top: 0 });
  }, []);

  if (!s.loaded) {
    return (
      <div className="ios">
        <div className="ios-shell">
          <p className="ios-empty" style={{ paddingTop: "40dvh" }}>
            Opening Reeve…
          </p>
        </div>
      </div>
    );
  }

  const shown: StepId | "home" = wide && screen === "home" ? s.current : screen;
  const detail =
    shown === "home" ? null : (
      <StepScreen key={shown} id={shown} s={s} go={go} back={!wide} />
    );

  return (
    <div className="ios">
      {wide ? (
        <div className="ios-shell ios-shell--split">
          <aside className="ios-side">
            <Home
              s={s}
              go={go}
              selected={shown === "home" ? undefined : shown}
              wide
            />
          </aside>
          <main className="ios-main">{detail}</main>
        </div>
      ) : (
        <div className="ios-shell">{detail ?? <Home s={s} go={go} />}</div>
      )}
    </div>
  );
}

function StepScreen({
  id,
  s,
  go,
  back,
}: {
  id: StepId;
  s: Studio;
  go: Go;
  back: boolean;
}) {
  const props = {
    s,
    go,
    back: back ? { label: "Reeve", onClick: () => go("home") } : undefined,
  };
  switch (id) {
    case "tell":
      return <TellScreen {...props} />;
    case "rules":
      return <RulesScreen {...props} />;
    case "test":
      return <TestScreen {...props} />;
    case "approve":
      return <ApproveScreen {...props} />;
    case "run":
      return <RunScreen {...props} />;
    case "proof":
      return <ProofScreen {...props} />;
  }
}

/** What each step says under its title on the home list. */
function subtitle(s: Studio, id: StepId): string {
  const st = s.state[id];
  const rules = s.record?.rulebook.cards.length ?? 0;
  switch (id) {
    case "tell":
      return s.record
        ? PACK[packOf(s.record.rulebook)].label
        : "Explain it like to a new employee";
    case "rules":
      return st === "later"
        ? "Shows up after you tell Reeve"
        : st === "problem"
          ? `${s.record!.issues.length} questions need your answer`
          : `${rules} rules`;
    case "test": {
      if (st === "busy") return "Testing…";
      if (st === "done" && s.run?.results) {
        const { passed, total } = summaryOf(s.run.results);
        return `Passed ${passed} of ${total} checks`;
      }
      if (st === "problem") return "Not passed yet, needs a fix";
      return st === "later"
        ? "After the rules are ready"
        : "Try it first in a practice month";
    }
    case "approve":
      return st === "done"
        ? `Approved ${new Date(s.record!.approval?.at ?? s.record!.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`
        : st === "now"
          ? "With Face ID or fingerprint"
          : "After the test passes";
    case "run":
      return !s.runnable
        ? "For shops: coming soon"
        : st === "now"
          ? "Ready to run"
          : "After you approve";
    case "proof":
      return s.ledger?.entries.length
        ? `${s.ledger.entries.length} entries, ${s.ledger.intact ? "all intact" : "some changed"}`
        : "Shows up after the test";
  }
}

function Home({
  s,
  go,
  selected,
  wide,
}: {
  s: Studio;
  go: Go;
  selected?: StepId;
  wide?: boolean;
}) {
  const next = STEP[s.current];
  return (
    <Screen
      title={
        <>
          {businessName(s)}, <em>running on its own.</em>
        </>
      }
      dock={
        wide ? undefined : (
          <Button onClick={() => go(s.current)} icon={next.icon}>
            {s.state[s.current] === "problem"
              ? `Fix: ${next.short}`
              : `Next: ${next.title}`}
          </Button>
        )
      }
    >
      <div>
        <div className="ios-status">
          <span>
            <strong>{s.doneCount} of 6</strong> steps done
          </span>
          <span>{s.approved ? "Active" : "Not active yet"}</span>
        </div>
        <Progress done={s.doneCount} total={6} />
      </div>
      {s.error && (
        <Banner tone="danger" onClose={() => s.setError(null)}>
          {s.error}
        </Banner>
      )}
      <Group>
        {s.order.map((id) => {
          const st = s.state[id];
          return (
            <Row
              key={id}
              icon={STEP[id].icon}
              tone={STEP[id].tone}
              title={STEP[id].title}
              subtitle={subtitle(s, id)}
              current={wide ? selected === id : id === s.current}
              trailing={
                st === "done" ? (
                  <span className="ios-pill ios-pill--ok">Done</span>
                ) : st === "problem" ? (
                  <span className="ios-pill ios-pill--bad">Needs a look</span>
                ) : st === "busy" ? (
                  <span className="ios-pill ios-pill--wait">Running</span>
                ) : undefined
              }
              onClick={() => go(id)}
            />
          );
        })}
      </Group>
      <Group footer="Every test runs in a separate sandbox. Your app and payment keys never reach the program.">
        <Row
          icon={Plug}
          tone="blue"
          title="Connected apps"
          subtitle="Gmail, Google Sheets, Telegram and more"
          href="?view=apps"
        />
        <Row
          icon={Smartphone}
          tone="plain"
          title="Owner app on your phone"
          subtitle="See today and approve from anywhere"
          href="?view=owner"
        />
        <Row
          icon={CodeXml}
          tone="plain"
          title="Developer mode"
          subtitle="Logs, code and full technical detail"
          href="?view=studio-pro"
        />
        <Row
          icon={CircleUserRound}
          tone="plain"
          title="Account"
          subtitle="Passkey, backup email and sign out"
          href="?view=akun"
        />
      </Group>
    </Screen>
  );
}

// ── Tell: a chat with Reeve ──

function TellScreen({ s, go, back }: ScreenProps) {
  const [change, setChange] = useState("");
  const [lastChange, setLastChange] = useState<string | null>(null);
  const [sheets, setSheets] = useState(false);
  const [models, setModels] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const samePack = s.record && packOf(s.record.rulebook) === s.pack;
  const revising = Boolean(samePack);
  const busy = s.busy === "compile" || s.busy === "revise";
  const who = PACK[s.pack].who;
  const model = s.providers.find((p) => p.id === s.provider);
  const rules = s.record?.rulebook.cards.map(plainRule) ?? [];

  // Grow the composer with its text, up to the cap in CSS.
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [s.sop, change, revising]);

  const text = revising ? change : s.sop;
  const setText = revising ? setChange : s.setSop;
  const voice = useVoice(setText);
  const sopFile = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  useEffect(() => {
    if (voice.error) s.setError(voice.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice.error]);
  const pickSopFile = async (f: File) => {
    setReading(true);
    try {
      const t = await sopTextFromFile(f);
      setText(text.trim() ? `${text.trim()}\n\n${t}` : t);
    } catch (e) {
      s.setError(e instanceof Error ? e.message : String(e));
    } finally {
      setReading(false);
    }
  };

  const send = () => {
    if (voice.listening) voice.stop();
    if (revising) {
      const text = change.trim();
      if (!text) return;
      setLastChange(text);
      setChange("");
      void s.revise(`${s.record!.sop}\n\nChange from the owner: ${text}`);
    } else void s.compile(s.sop);
  };
  const canSend =
    !busy && (revising ? change.trim().length > 3 : s.sop.trim().length >= 20);

  return (
    <Screen
      title="Tell"
      back={back}
      bottom={
        <div className="ios-composer">
          <div className="ios-composer__field">
            <textarea
              ref={area}
              rows={1}
              aria-label={
                revising ? "Write a change" : "How your business works"
              }
              placeholder={
                revising ? "Write a change…" : "Tell Reeve how your business works…"
              }
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <button
              type="button"
              className="ios-tool"
              onClick={() => sopFile.current?.click()}
              disabled={reading}
              aria-label="Upload a PDF or Excel file"
              title="Upload a PDF or Excel file"
            >
              <Paperclip size={20} strokeWidth={2.2} />
            </button>
            {voice.supported && (
              <button
                type="button"
                className={`ios-tool${voice.listening ? " is-on" : ""}`}
                onClick={() => (voice.listening ? voice.stop() : voice.start(text))}
                aria-label={voice.listening ? "Stop recording" : "Speak"}
                aria-pressed={voice.listening}
                title={voice.listening ? "Stop recording" : "Speak"}
              >
                {voice.listening ? <Square size={16} fill="currentColor" /> : <Mic size={20} strokeWidth={2.2} />}
              </button>
            )}
            <input
              ref={sopFile}
              className="ios-hidden-input"
              type="file"
              accept={SOP_ACCEPT}
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void pickSopFile(f);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              className="ios-send"
              onClick={send}
              disabled={!canSend}
              aria-label="Send to Reeve"
            >
              <ArrowUp size={20} strokeWidth={2.8} />
            </button>
          </div>
          <p className="ios-composer__hint">
            Read by {model?.label ?? "an AI model"} ·{" "}
            <button
              type="button"
              className="ios-btn--plain"
              style={{ color: "var(--tint)", cursor: "pointer" }}
              onClick={() => setModels(true)}
            >
              change
            </button>
          </p>
        </div>
      }
    >
      <div className="ios-chat" aria-live="polite">
        <Bubble from="reeve">
          Hi, I'm Reeve. Which business do you want to run on autopilot?
        </Bubble>
        <div className="ios-choices" role="group" aria-label="Business type">
          {(s.packs.length
            ? s.packs.map((p) => p.id)
            : (Object.keys(PACK) as PackId[])
          ).map((id) => {
            const P = PACK[id];
            return (
              <button
                key={id}
                type="button"
                className="ios-choice"
                aria-pressed={s.pack === id}
                onClick={() => s.choosePack(id)}
                disabled={busy}
              >
                <P.icon size={18} aria-hidden /> {P.label}
              </button>
            );
          })}
        </div>

        {(s.pack === "generic" || s.pack === "rent-collection") && (
          <>
            <Bubble from="reeve">
              Where do you keep your list of {who}? You can start with a sample.
            </Bubble>
            <div className="ios-choices" role="group" aria-label="Data source">
              <button
                type="button"
                className="ios-choice"
                aria-pressed={s.datasetId === "" || s.datasetId === "sample"}
                onClick={() =>
                  s.setDatasetId(s.pack === "generic" ? "sample" : "")
                }
              >
                Use a sample
              </button>
              {s.datasets.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className="ios-choice"
                  aria-pressed={s.datasetId === d.id}
                  onClick={() => s.setDatasetId(d.id)}
                >
                  {d.name}
                </button>
              ))}
              <button
                type="button"
                className="ios-choice"
                onClick={() => setSheets(true)}
              >
                <FileSpreadsheet size={18} aria-hidden /> Google Sheets
              </button>
              <button
                type="button"
                className="ios-choice"
                onClick={() => file.current?.click()}
                disabled={s.busy === "upload"}
              >
                <Upload size={18} aria-hidden />{" "}
                {s.busy === "upload" ? "Uploading…" : "CSV / Excel"}
              </button>
              <input
                ref={file}
                className="ios-hidden-input"
                type="file"
                accept={DATA_ACCEPT}
                tabIndex={-1}
                aria-hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void s.uploadCsv(f);
                  e.target.value = "";
                }}
              />
            </div>
          </>
        )}

        <Bubble from="reeve">
          {revising
            ? "Here is what I understood from your story. Want to change something? Just write it below, for example “late fee 3%”."
            : "Now tell me how you work day to day, like you would explain it to a new employee. I filled in a sample below; change it as you like."}
        </Bubble>

        {s.record && revising && (
          <Bubble from="owner">
            {s.record.sop.split("\n").filter(Boolean).slice(0, 6).join("\n")}
            {s.record.sop.split("\n").filter(Boolean).length > 6 ? "\n…" : ""}
          </Bubble>
        )}
        {lastChange && <Bubble from="owner">{lastChange}</Bubble>}

        {busy && (
          <Bubble from="reeve">
            <span
              className="ios-spinner"
              style={{
                display: "inline-block",
                verticalAlign: "-3px",
                marginRight: 8,
              }}
              aria-hidden
            />
            Reading your story…
          </Bubble>
        )}

        {s.record && revising && !busy && (
          <Bubble from="reeve">
            {s.record.parentId ? "Updated. " : ""}I found{" "}
            {rules.length} rules.
            {s.record.issues.length
              ? ` ${s.record.issues.length} questions need your answer.`
              : ""}
            <div className="rule-stack" style={{ marginTop: 10 }}>
              {rules.slice(0, 2).map((r) => (
                <RuleBlock key={r.id} rule={r} />
              ))}
            </div>
            <Button kind="tinted" small onClick={() => go("rules")}>
              See all rules
            </Button>
          </Bubble>
        )}

        {s.error && (
          <Banner tone="danger" onClose={() => s.setError(null)}>
            {s.error}
          </Banner>
        )}
      </div>

      <SheetsImport open={sheets} onClose={() => setSheets(false)} s={s} />
      <Sheet
        open={models}
        onClose={() => setModels(false)}
        title="Who reads your story"
      >
        <Group footer="Whichever model you pick, the Auditor checks the result the same way.">
          {s.providers.map((p) => (
            <Row
              key={p.id}
              title={p.label}
              subtitle={
                p.available
                  ? `${p.price}${p.note ? ` · ${p.note}` : ""}`
                  : "Not set up on the server"
              }
              disabled={!p.available}
              onClick={() => {
                s.setProvider(p.id);
                setModels(false);
              }}
              chevron={false}
              trailing={
                p.id === s.provider ? (
                  <span className="ios-pill ios-pill--ok">In use</span>
                ) : undefined
              }
            />
          ))}
        </Group>
      </Sheet>
    </Screen>
  );
}

/** Pull rows from a Google Sheet through the connected Google account. */
function SheetsImport({
  open,
  onClose,
  s,
}: {
  open: boolean;
  onClose: () => void;
  s: Studio;
}) {
  const [link, setLink] = useState("");
  const [range, setRange] = useState("Sheet1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id =
    link.match(/\/d\/([a-zA-Z0-9-_]+)/)?.[1] ??
    (/^[a-zA-Z0-9-_]{20,}$/.test(link.trim()) ? link.trim() : "");
  const pull = async () => {
    setBusy(true);
    setError(null);
    try {
      const d = await api.datasetFromApp(
        `Google Sheets ${range}`,
        "GOOGLESHEETS_VALUES_GET",
        { spreadsheet_id: id, range },
      );
      s.setDatasetId(d.id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Import from Google Sheets">
      <Group
        footer={
          <>
            Through your connected Google account. Not connected yet? Open{" "}
            <a href="?view=apps">Connected apps</a>.
          </>
        }
      >
        <li className="ios-field">
          <label htmlFor="sheet-link">Spreadsheet link</label>
          <input
            id="sheet-link"
            inputMode="url"
            autoComplete="off"
            placeholder="https://docs.google.com/spreadsheets/d/…"
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
        </li>
        <li className="ios-field ios-row">
          <label htmlFor="sheet-range">Tab name</label>
          <input
            id="sheet-range"
            value={range}
            onChange={(e) => setRange(e.target.value)}
          />
        </li>
      </Group>
      {error && <Banner tone="danger">{error}</Banner>}
      <Button onClick={pull} disabled={!id || !range.trim()} busy={busy}>
        Import the data
      </Button>
    </Sheet>
  );
}

// ── Rules: Shortcuts-style blocks ──

function RulesScreen({ s, go, back }: ScreenProps) {
  const [editing, setEditing] = useState<PlainRule | null>(null);
  const [answer, setAnswer] = useState<{
    card: string;
    message: string;
  } | null>(null);
  const [text, setText] = useState("");
  const [detail, setDetail] = useState(false);
  if (!s.record) {
    return (
      <Screen
        title="Rules"
        back={back}
        dock={
          <Button onClick={() => go("tell")}>Tell Reeve about your business first</Button>
        }
      >
        <p className="ios-lede">
          Rules show up here after you tell Reeve about your business.
        </p>
      </Screen>
    );
  }
  const rules = s.record.rulebook.cards.map(plainRule);
  const changed = new Map(
    (s.record.diff ?? [])
      .filter((d) => d.kind !== "removed")
      .map((d) => [d.id, d.kind as "added" | "changed"]),
  );
  const groups: [PlainRule["kind"], string][] = [
    ["when", "What Reeve does"],
    ["never", "Limits"],
    ["target", "Target"],
  ];
  const checks = (s.record.toolChecks ?? []).filter(
    (c, i, all) => all.findIndex((x) => x.tool === c.tool) === i,
  );
  const save = () => {
    const what = editing
      ? `the rule "${editing.when}: ${editing.then}"`
      : answer
        ? `the question "${answer.message}"`
        : "the rules";
    void s
      .revise(
        `${s.record!.sop}\n\nChange from the owner for ${what}: ${text.trim()}`,
      )
      .then((ok) => {
        if (!ok) return;
        setEditing(null);
        setAnswer(null);
        setText("");
      });
  };
  const close = () => {
    setEditing(null);
    setAnswer(null);
    setText("");
  };

  return (
    <Screen
      title="Rules"
      back={back}
      trailing={
        <button
          type="button"
          className="ios-btn ios-btn--plain"
          onClick={() => setDetail(true)}
        >
          See details
        </button>
      }
      dock={
        <Button
          onClick={() => {
            void s.test();
            go("test");
          }}
          disabled={s.busy !== null || s.record.issues.length > 0}
          icon={FlaskConical}
        >
          Test these rules
        </Button>
      }
    >
      <p className="ios-lede">
        This is what Reeve understood from your story. Tap a rule to change it.
      </p>

      {s.error && (
        <Banner tone="danger" onClose={() => s.setError(null)}>
          {s.error}
        </Banner>
      )}

      {s.record.issues.length > 0 && (
        <Group
          header="Needs your answer"
          footer="The test can start once everything is answered."
        >
          {s.record.issues.map((i) => (
            <Row
              key={i.card + i.message}
              icon={TriangleAlert}
              tone="danger"
              title={i.message}
              onClick={() => setAnswer(i)}
            />
          ))}
        </Group>
      )}

      {groups.map(([kind, header]) => {
        const list = rules.filter((r) => r.kind === kind);
        if (!list.length) return null;
        return (
          <div key={kind}>
            <h2 className="ios-group__header">{header}</h2>
            <div className="rule-stack">
              {list.map((r) => (
                <RuleBlock
                  key={r.id}
                  rule={r}
                  changed={changed.get(r.id)}
                  onClick={() => setEditing(r)}
                />
              ))}
            </div>
          </div>
        );
      })}

      {(s.record.rulebook.questions ?? []).length > 0 && (
        <Group
          header="Questions from Reeve"
          footer="Optional. Your answers make the rules more precise."
        >
          {s.record.rulebook.questions.map((q) => (
            <Row
              key={q}
              icon={MessageCircle}
              tone="blue"
              title={q}
              onClick={() => setAnswer({ card: "question", message: q })}
            />
          ))}
        </Group>
      )}

      {checks.length > 0 && (
        <Group
          header="Apps in use"
          footer={
            <>
              Apps that are not connected only log actions, nothing is sent. Connect them in{" "}
              <a href="?view=apps">Connected apps</a>.
            </>
          }
        >
          {checks.map((c) => (
            <Row
              key={c.tool}
              title={toolWords(c.tool)}
              trailing={
                c.status === "ok" ? (
                  <span className="ios-pill ios-pill--ok">Connected</span>
                ) : c.status === "log_only" ? (
                  <span className="ios-pill">Log only</span>
                ) : (
                  <span className="ios-pill ios-pill--bad">
                    {c.status === "not_connected"
                      ? "Not connected"
                      : "Needs a look"}
                  </span>
                )
              }
            />
          ))}
        </Group>
      )}

      <CostPanel rulebookId={s.record.id} />

      <Sheet
        open={Boolean(editing || answer)}
        onClose={close}
        title={answer ? "Answer the question" : "Change this rule"}
      >
        {editing && <RuleBlock rule={editing} />}
        {answer && <Banner tone="info">{answer.message}</Banner>}
        <Group footer="Changes are saved as a new version. The approved version stays in force until you approve the new one.">
          <li className="ios-field">
            <label htmlFor="rule-change">
              {answer ? "Your answer" : "What should it become?"}
            </label>
            <textarea
              id="rule-change"
              autoFocus
              placeholder={
                answer ? "Write your answer…" : "Example: send the reminder only 2 days after the due date"
              }
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </li>
        </Group>
        {s.error && <Banner tone="danger">{s.error}</Banner>}
        <Button
          onClick={save}
          disabled={text.trim().length < 3}
          busy={s.busy === "revise"}
        >
          Save changes
        </Button>
      </Sheet>

      <Sheet
        open={detail}
        onClose={() => setDetail(false)}
        title="Rule details"
      >
        <Group>
          <Row title="Read by" value={s.record.provider} />
          <Row
            title="Version"
            value={
              s.record.parentId
                ? `revision of ${s.record.parentId.slice(0, 8)}`
                : "first"
            }
          />
          <Row title="Status" value={s.record.status} />
        </Group>
        <pre className="ios-code">
          {JSON.stringify(s.record.rulebook, null, 2)}
        </pre>
      </Sheet>
    </Screen>
  );
}
