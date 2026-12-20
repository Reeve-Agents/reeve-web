import {
  Check,
  CircleCheck,
  CircleX,
  ExternalLink,
  FlaskConical,
  Landmark,
  LoaderCircle,
  Play,
  ScanFace,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useState } from "react";
import { api, type LedgerView } from "../api";
import type { JobResults } from "@reeve/core";
import { CostPanel } from "./Cost";
import { dayDate, eventWords, longDate, monthWords, plainRule } from "./plain";
import { businessName, type ScreenProps } from "./nav";
import { Banner, Button, Group, Row, Screen, Sheet } from "./ui";

/** Every check the Builder's tests, the Auditor's spec and the planted defects ran, as one count. */
export function summaryOf(r: JobResults) {
  const total = r.builder_tests.ran + r.audit_spec.ran + r.mutation.total;
  const passed =
    r.builder_tests.ran -
    r.builder_tests.failed +
    (r.audit_spec.ran - r.audit_spec.failed) +
    r.mutation.killed;
  return { passed, total };
}

const STAGES = [
  "Writing a program from your rules",
  "Running it in a separate sandbox",
  "The Auditor tries to break it",
  "Recording the result as proof",
];

function stageOf(log: { line: string }[], status: string): number {
  if (status === "queued") return 0;
  const text = log.map((l) => l.line.toLowerCase()).join("\n");
  if (/receipt|ledger/.test(text)) return 3;
  if (/audit|mutant|spec/.test(text)) return 2;
  if (/sandbox|createos|local/.test(text)) return 1;
  return 0;
}

// ── Test ──

export function TestScreen({ s, go, back }: ScreenProps) {
  const [detail, setDetail] = useState(false);
  const run = s.run && s.run.rulebookId === s.record?.id ? s.run : null;
  const results = run?.results ?? null;

  if (!s.record) {
    return (
      <Screen
        title="Test"
        back={back}
        dock={
          <Button onClick={() => go("tell")}>Describe your business first</Button>
        }
      >
        <p className="ios-lede">
          The test starts once Reeve has your rules.
        </p>
      </Screen>
    );
  }

  let hero: {
    mark: "ok" | "bad" | "wait";
    icon: typeof Check;
    title: string;
    sub: string;
  };
  let dock;
  if (!run) {
    hero = {
      mark: "wait",
      icon: FlaskConical,
      title: "Try it on a practice month first",
      sub: "Reeve runs your rules on one sample month. Then a separate Auditor tries to break them, before you approve anything.",
    };
    dock = (
      <Button
        onClick={() => void s.test()}
        busy={s.busy === "test"}
        disabled={s.record.issues.length > 0}
        icon={Play}
      >
        Start the test
      </Button>
    );
  } else if (s.testing) {
    hero = {
      mark: "wait",
      icon: LoaderCircle,
      title: "Testing…",
      sub: "Usually under a minute. You can close this screen.",
    };
    dock = undefined;
  } else if (run.status === "error") {
    hero = {
      mark: "bad",
      icon: CircleX,
      title: "The test could not run",
      sub: "This is a technical problem, not your rules. Try again in a moment.",
    };
    dock = (
      <Button onClick={() => void s.test()} busy={s.busy === "test"}>
        Try again
      </Button>
    );
  } else if (s.passed && results) {
    const { passed, total } = summaryOf(results);
    hero = {
      mark: "ok",
      icon: CircleCheck,
      title: `Passed ${passed} of ${total} checks`,
      sub: `The Auditor planted ${results.mutation.total} defects in the program on purpose, and every one was caught. Your rules are safe to approve.`,
    };
    dock = (
      <Button onClick={() => go("approve")} icon={ScanFace}>
        Next: Approve
      </Button>
    );
  } else {
    hero = {
      mark: "bad",
      icon: TriangleAlert,
      title: "Not passed yet",
      sub: "The Auditor found something that does not match your description. Change the rules, then test again.",
    };
    dock = (
      <Button onClick={() => go("rules")} icon={TriangleAlert}>
        Change the rules
      </Button>
    );
  }
  const Icon = hero.icon;
  const stage = run ? stageOf(run.log, run.status) : 0;
  const allFindings = run?.verdict?.findings ?? [];
  // On a pass the Auditor's notes are technical; they stay in "See details".
  const findings = s.passed
    ? []
    : allFindings.filter((f) => f.severity !== "info");
  const events =
    results?.simulation.events.filter(
      (e) => e.type !== "status" && e.type !== "sales",
    ) ?? [];

  return (
    <Screen
      title="Test"
      back={back}
      trailing={
        run && (
          <button
            type="button"
            className="ios-btn ios-btn--plain"
            onClick={() => setDetail(true)}
          >
            See details
          </button>
        )
      }
      dock={dock}
    >
      <div className="ios-hero">
        <span
          className={`ios-hero__mark${hero.mark === "bad" ? " ios-hero__mark--bad" : hero.mark === "wait" ? " ios-hero__mark--wait" : ""}`}
        >
          <Icon
            size={40}
            strokeWidth={2}
            className={s.testing ? "ios-spin" : undefined}
            style={
              s.testing
                ? { animation: "ios-spin 1.1s linear infinite" }
                : undefined
            }
            aria-hidden
          />
        </span>
        <h2 className="ios-hero__title">{hero.title}</h2>
        <p className="ios-hero__sub">{hero.sub}</p>
      </div>

      {s.error && (
        <Banner tone="danger" onClose={() => s.setError(null)}>
          {s.error}
        </Banner>
      )}
      {run?.error && <Banner tone="danger">{run.error}</Banner>}

      {(s.testing || !run) && (
        <Group header={run ? "Steps" : "What will happen"}>
          {STAGES.map((label, i) => (
            <Row
              key={label}
              title={label}
              trailing={
                !run ? undefined : i < stage ? (
                  <Check
                    className="ios-check"
                    size={20}
                    strokeWidth={2.6}
                    aria-label="done"
                  />
                ) : i === stage ? (
                  <span className="ios-pill ios-pill--wait">Running</span>
                ) : undefined
              }
            />
          ))}
        </Group>
      )}

      {findings.length > 0 && (
        <Group header="What the Auditor found">
          {findings.map((f, i) => (
            <Row
              key={i}
              icon={TriangleAlert}
              tone={f.severity === "blocker" ? "danger" : "plain"}
              title={f.message}
              subtitle={
                f.severity === "blocker" ? "Must be fixed" : "Note"
              }
            />
          ))}
        </Group>
      )}

      {results && !s.testing && (
        <>
          <Group
            header="Practice month results"
            footer="Numbers from a sample month, not a promise for a real month."
          >
            {monthWords(results.simulation.summary).map((m) => (
              <Row key={m.label} title={m.label} value={m.value} />
            ))}
          </Group>
          {events.length > 0 && (
            <Group header="Examples of what Reeve did">
              {events.slice(0, 8).map((e, i) => (
                <Row
                  key={i}
                  title={eventWords(e)}
                  subtitle={`${dayDate(e.date)}${e.tenant_id && e.tenant_id !== "-" ? ` · ${e.tenant_id}` : ""}`}
                />
              ))}
            </Group>
          )}
        </>
      )}

      <Sheet
        open={detail}
        onClose={() => setDetail(false)}
        title="Test details"
      >
        {results && (
          <Group header="Checks">
            <Row
              title="Builder tests"
              value={`${results.builder_tests.ran - results.builder_tests.failed}/${results.builder_tests.ran}`}
            />
            <Row
              title="Auditor spec"
              value={`${results.audit_spec.ran - results.audit_spec.failed}/${results.audit_spec.ran}`}
            />
            <Row
              title="Planted defects caught"
              value={`${results.mutation.killed}/${results.mutation.total}`}
            />
            <Row
              title="Limits broken"
              value={String(results.constraints.violations.length)}
            />
          </Group>
        )}
        {allFindings.length > 0 && (
          <Group header="Auditor notes">
            {allFindings.map((f, i) => (
              <Row
                key={i}
                title={f.message}
                subtitle={`${f.severity} · ${f.code}`}
              />
            ))}
          </Group>
        )}
        {run && (
          <Group header="Sandbox">
            <Row title="Ran on" value={run.backend ?? "-"} />
            {run.sandboxId && (
              <Row
                title="Sandbox"
                subtitle={<span className="ios-mono">{run.sandboxId}</span>}
              />
            )}
            {run.receipt && (
              <Row
                title="Receipt"
                subtitle={
                  <span className="ios-mono">{run.receipt.receipt_hash}</span>
                }
              />
            )}
          </Group>
        )}
        {run?.rulesPy && (
          <div>
            <h2 className="ios-group__header">
              Program written by the Builder (rules.py)
            </h2>
            <pre className="ios-code">{run.rulesPy}</pre>
          </div>
        )}
        {run && run.log.length > 0 && (
          <div>
            <h2 className="ios-group__header">Log</h2>
            <pre className="ios-code">
              {run.log
                .map(
                  (l) => `${(l.ms / 1000).toFixed(1).padStart(5)}s  ${l.line}`,
                )
                .join("\n")}
            </pre>
          </div>
        )}
      </Sheet>
    </Screen>
  );
}

// ── Approve: a Face ID sheet ──

export function ApproveScreen({ s, go, back }: ScreenProps) {
  const [sheet, setSheet] = useState(false);
  const hasKey = (s.health?.passkeys ?? 0) > 0;
  const rules = s.record?.rulebook.cards.map(plainRule) ?? [];

  if (s.approved && s.record) {
    return (
      <Screen
        title="Approve"
        back={back}
        dock={
          s.runnable ? (
            <Button onClick={() => go("run")} icon={Play}>
              Next: Run
            </Button>
          ) : undefined
        }
      >
        <div className="ios-hero">
          <span className="ios-hero__mark">
            <CircleCheck size={40} strokeWidth={2} aria-hidden />
          </span>
          <h2 className="ios-hero__title">You approved this</h2>
          <p className="ios-hero__sub">
            Reeve runs only these rules. Any change needs your approval
            again.
          </p>
        </div>
        <Group>
          <Row
            title="Approved"
            value={s.record.approval ? longDate(s.record.approval.at) : "-"}
          />
          {s.record.approval && (
            <Row
              title="Recorded in proof"
              value={`#${s.record.approval.ledgerSeq}`}
              onClick={() => go("proof")}
            />
          )}
        </Group>
        <CostPanel rulebookId={s.record.id} />
      </Screen>
    );
  }

  if (!s.passed || !s.record || !s.run?.results) {
    return (
      <Screen
        title="Approve"
        back={back}
        dock={<Button onClick={() => go("test")}>Go to Test</Button>}
      >
        <div className="ios-hero">
          <span className="ios-hero__mark ios-hero__mark--wait">
            <ScanFace size={40} strokeWidth={2} aria-hidden />
          </span>
          <h2 className="ios-hero__title">Test first</h2>
          <p className="ios-hero__sub">
            The approve button appears after your rules pass the test. That is how
            Reeve protects your business.
          </p>
        </div>
      </Screen>
    );
  }

  const { passed, total } = summaryOf(s.run.results);
  const nevers = rules.filter((r) => r.kind === "never").length;
  return (
    <Screen
      title="Approve"
      back={back}
      dock={
        <Button onClick={() => setSheet(true)} icon={ScanFace}>
          Approve with Face ID
        </Button>
      }
    >
      <p className="ios-lede">
        Check once more. After you approve, Reeve starts working with
        these rules.
      </p>
      <Group header="What you are approving">
        <Row
          icon={ShieldCheck}
          tone="violet"
          title={`${rules.length} rules`}
          subtitle={nevers ? `Including ${nevers} limits` : undefined}
          onClick={() => go("rules")}
        />
        <Row
          icon={FlaskConical}
          tone="teal"
          title={`Passed ${passed} of ${total} checks`}
          subtitle="Practice month test"
          onClick={() => go("test")}
        />
      </Group>
      <Group footer="Approval uses your device key (passkey). Reeve never sees your fingerprint or face.">
        <Row
          title="This device"
          value={hasKey ? "Registered" : "Not registered"}
        />
      </Group>
      <CostPanel rulebookId={s.record.id} />

      <Sheet
        open={sheet}
        onClose={() => setSheet(false)}
        title="Approve rules"
      >
        <div className="ios-faceid">
          <span
            className={`ios-faceid__glyph${s.busy === "approve" || s.busy === "passkey" ? " is-busy" : ""}`}
          >
            <ScanFace size={52} strokeWidth={1.6} aria-hidden />
          </span>
          <h3 className="ios-hero__title">{businessName(s)}</h3>
          <p className="ios-hero__sub">
            {hasKey
              ? "Confirm with Face ID, Touch ID or your device screen lock."
              : "Register this device once, then approve with Face ID, Touch ID or your screen lock."}
          </p>
        </div>
        {s.error && <Banner tone="danger">{s.error}</Banner>}
        {!hasKey ? (
          <Button
            onClick={() => void s.registerPasskey()}
            busy={s.busy === "passkey"}
          >
            Register this device
          </Button>
        ) : (
          <Button
            onClick={() => void s.approve().then((ok) => ok && setSheet(false))}
            busy={s.busy === "approve"}
            icon={ScanFace}
          >
            {s.busy === "approve" ? "Waiting for your device…" : "Approve"}
          </Button>
        )}
      </Sheet>
    </Screen>
  );
}

// ── Proof: Wallet-style activity of the hash-chained ledger ──

const KIND: Record<string, string> = {
  receipt: "Test",
  approval: "Approval",
  operation: "Day run",
  anchor: "Sealed on a blockchain",
};
type Entry = LedgerView["entries"][number];
const CHAIN: Record<string, string> = {
  "monad-testnet": "Monad (testnet)",
  "base-sepolia": "Base Sepolia (testnet)",
};
const kindWord = (e: Entry) =>
  e.kind === "anchor" && !e.tx
    ? "Sealed in the local record"
    : (KIND[e.kind] ?? e.kind);

export function ProofScreen({ s, back }: ScreenProps) {
  const [anchor, setAnchor] = useState<{
    configured: boolean;
    chain?: string;
  } | null>(null);
  const [open, setOpen] = useState<Entry | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [check, setCheck] = useState<{
    local: boolean;
    onChain: { ok: boolean; reason?: string } | null;
    reason?: string;
  } | null>(null);
  useEffect(() => {
    void api
      .anchorInfo()
      .then(setAnchor)
      .catch(() => setAnchor(null));
  }, []);
  const entries = s.ledger?.entries ?? [];
  const last = entries.find((e) => e.kind === "anchor");
  const receiptsSince = last
    ? entries.filter((e) => e.kind === "receipt" && e.seq > last.seq).length
    : entries.filter((e) => e.kind === "receipt").length;

  const seal = async () => {
    setBusy("seal");
    setError(null);
    try {
      await api.anchorNow();
      await s.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };
  const verify = async (seq: number) => {
    setBusy("verify");
    setCheck(null);
    try {
      setCheck(await api.verifyAnchor(seq));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen
      title="Proof"
      back={back}
      dock={
        anchor?.configured && receiptsSince > 0 ? (
          <Button onClick={seal} busy={busy === "seal"} icon={Landmark}>
            Seal {receiptsSince} new entries
          </Button>
        ) : undefined
      }
    >
      <div className="ios-hero">
        <span
          className={`ios-hero__mark${s.ledger && !s.ledger.intact ? " ios-hero__mark--bad" : ""}`}
        >
          <ShieldCheck size={40} strokeWidth={2} aria-hidden />
        </span>
        <h2 className="ios-hero__title">
          {!entries.length
            ? "No entries yet"
            : s.ledger?.intact
              ? "All entries intact"
              : "Some entries changed"}
        </h2>
        <p className="ios-hero__sub">
          Every test, approval and day run is recorded in a chain.
          Changing one entry breaks every entry after it.
        </p>
      </div>
      {error && (
        <Banner tone="danger" onClose={() => setError(null)}>
          {error}
        </Banner>
      )}

      {last && (
        <Group
          header="Latest seal"
          footer={
            last.tx
              ? "A fingerprint of every entry is published on a test blockchain, so anyone can check it. This is proof only, not a payment."
              : "This seal is only in Reeve's record. The next seal is published on a test blockchain once the server is set up."
          }
        >
          <Row
            icon={Landmark}
            tone="blue"
            title={
              last.tx
                ? `Sealed on ${CHAIN[String(last.anchor)] ?? String(last.anchor)}`
                : "Sealed in the local record"
            }
            subtitle={`${String(last.leaves ?? "")} entries · ${longDate(last.at)}`}
            onClick={() => setOpen(last)}
          />
        </Group>
      )}
      {!last && anchor && !anchor.configured && entries.length > 0 && (
        <Banner tone="info">
          Blockchain sealing is not set up on this server. Entries are still
          chained and can be checked.
        </Banner>
      )}

      {entries.length > 0 && (
        <Group header="Entries">
          {entries.map((e) => (
            <Row
              key={e.seq}
              title={kindWord(e)}
              subtitle={longDate(e.at)}
              value={`#${e.seq}`}
              onClick={() => setOpen(e)}
            />
          ))}
        </Group>
      )}

      <Sheet
        open={open !== null}
        onClose={() => {
          setOpen(null);
          setCheck(null);
        }}
        title={open ? `${kindWord(open)} #${open.seq}` : ""}
      >
        {open?.kind === "anchor" && (
          <>
            <div className="ios-btn-row">
              <Button
                kind="tinted"
                onClick={() => void verify(open.seq)}
                busy={busy === "verify"}
              >
                Check on the blockchain
              </Button>
              {typeof open.explorer === "string" && (
                <a
                  className="ios-btn ios-btn--tinted"
                  href={open.explorer}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink size={18} aria-hidden />{" "}
                  <span>Open explorer</span>
                </a>
              )}
            </div>
            {check && (
              <Group>
                <Row
                  title="Reeve's record matches"
                  trailing={
                    <span
                      className={`ios-pill ${check.local ? "ios-pill--ok" : "ios-pill--bad"}`}
                    >
                      {check.local ? "Match" : "No match"}
                    </span>
                  }
                />
                <Row
                  title="The blockchain holds this seal"
                  subtitle={check.onChain?.reason ?? check.reason}
                  trailing={
                    <span
                      className={`ios-pill ${check.onChain?.ok ? "ios-pill--ok" : "ios-pill--bad"}`}
                    >
                      {check.onChain === null
                        ? "Local only"
                        : check.onChain.ok
                          ? "Match"
                          : "No match"}
                    </span>
                  }
                />
              </Group>
            )}
          </>
        )}
        <pre className="ios-code">
          {open ? JSON.stringify(open, null, 2) : ""}
        </pre>
      </Sheet>
    </Screen>
  );
}
