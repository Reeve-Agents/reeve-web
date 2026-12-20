import { startAuthentication } from "@simplewebauthn/browser";
import {
  Banknote,
  Check,
  ExternalLink,
  Play,
  ScanFace,
  Store,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  api,
  type GenericOperation,
  type RailInfo,
  type RentOperation,
  type RulebookRecord,
} from "../api";
import { CostPanel } from "./Cost";
import { dayDate, rupiah, toolWords } from "./plain";
import type { ScreenProps } from "./nav";
import { packOf } from "./useStudio";
import { Banner, Button, Group, Row, Screen, Sheet } from "./ui";
import { WhatsAppQueue } from "./WhatsApp";

const DAY = 86_400_000;
const addDays = (date: string, n: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY)
    .toISOString()
    .slice(0, 10);
const dayNumber = (start: string, date: string) =>
  Math.round((Date.parse(date) - Date.parse(start)) / DAY) + 1;

const PAY: Record<string, [string, string]> = {
  paid: ["Paid", "ios-pill--ok"],
  open: ["Unpaid", "ios-pill--wait"],
  expired: ["Expired", "ios-pill--bad"],
  void: ["Cancelled", ""],
};

const ACTION: Record<string, string> = {
  invoice: "Invoice sent",
  reminder: "Reminder sent",
  late_fee: "Late fee charged",
  notice: "Notice sent",
  payment: "Payment recorded",
  credit: "Overpayment credited",
  refund_request: "Refund approval requested",
  kpi_alert: "Target missed",
};

/** An action whose message Reeve wrote but did not send (the owner sends it from their own WhatsApp). The core outcome type does not list it yet. */
const isPrepared = (outcome: string) => outcome === "prepared";
const PREPARED_ACTION: Record<string, string> = {
  reminder: "Reminder ready to send",
  notice: "Notice ready to send",
};

export function RunScreen(props: ScreenProps) {
  const { s, go, back } = props;
  if (!s.record || !s.approved) {
    return (
      <Screen
        title="Run"
        back={back}
        dock={
          <Button onClick={() => go(s.passed ? "approve" : "test")}>
            {s.passed ? "Go to Approve" : "Go to Test"}
          </Button>
        }
      >
        <div className="ios-hero">
          <span className="ios-hero__mark ios-hero__mark--wait">
            <Play size={40} strokeWidth={2} aria-hidden />
          </span>
          <h2 className="ios-hero__title">Approve first</h2>
          <p className="ios-hero__sub">
            Reeve only works in your real apps after you approve rules
            that passed the test.
          </p>
        </div>
      </Screen>
    );
  }
  const pack = packOf(s.record.rulebook);
  if (pack === "minimarket") {
    return (
      <Screen title="Run" back={back}>
        <div className="ios-hero">
          <span className="ios-hero__mark ios-hero__mark--wait">
            <Store size={40} strokeWidth={2} aria-hidden />
          </span>
          <h2 className="ios-hero__title">For shops: coming soon</h2>
          <p className="ios-hero__sub">
            Your shop rules passed the test and are approved. We are still
            building the links to the till and suppliers.
          </p>
        </div>
      </Screen>
    );
  }
  return pack === "generic" ? (
    <GenericRun
      record={s.record}
      hasKey={(s.health?.passkeys ?? 0) > 0}
      onChange={s.refresh}
      back={back}
    />
  ) : (
    <RentRun
      record={s.record}
      hasKey={(s.health?.passkeys ?? 0) > 0}
      onChange={s.refresh}
      back={back}
    />
  );
}

function useGuard<T>(set: (v: T) => void, onChange: () => Promise<void>) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const guard = useCallback(
    async (label: string, fn: () => Promise<T | void>) => {
      setBusy(label);
      setError(null);
      try {
        const next = await fn();
        if (next) set(next);
        void onChange();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(null);
      }
    },
    [set, onChange],
  );
  return { busy, error, setError, guard };
}

interface RunProps {
  record: RulebookRecord;
  hasKey: boolean;
  onChange: () => Promise<void>;
  back?: ScreenProps["back"];
}

// ── Rent: bills on a payment rail (test mode) ──

function RentRun({ record, hasKey, onChange, back }: RunProps) {
  const lineage = (record.lineage ?? []).join(",");
  const [rails, setRails] = useState<RailInfo[]>([]);
  const [rail, setRail] = useState("mock");
  const [op, setOp] = useState<RentOperation | null>(null);
  const [transfer, setTransfer] = useState(false);
  const [tenant, setTenant] = useState("");
  const [amount, setAmount] = useState(1_500_000);
  const { busy, error, setError, guard } = useGuard<RentOperation>(
    setOp,
    onChange,
  );

  useEffect(() => {
    void api.rails().then((list) => {
      setRails(list);
      const first =
        list.find((r) => r.available && r.id !== "mock") ??
        list.find((r) => r.available);
      if (first) setRail(first.id);
    });
    const ids = [record.id, ...lineage.split(",").filter(Boolean)];
    void api
      .operations()
      .then((list) =>
        setOp(
          (list.find((o) => ids.includes(o.rulebookId) && !("kind" in o)) as
            RentOperation | undefined) ?? null,
        ),
      );
  }, [record.id, lineage]);

  useEffect(() => {
    if (op?.status !== "running") return;
    const t = setInterval(async () => {
      const next = await api.operation(op.id);
      setOp(next);
      if (next.status !== "running") void onChange();
    }, 700);
    return () => clearInterval(t);
  }, [op, onChange]);

  const refund = (exId: string, needsPasskey: boolean) =>
    guard(`refund-${exId}`, async () => {
      if (!op) return;
      if (!needsPasskey) return api.refund(op.id, exId);
      const { options } = await api.refundOptions(op.id, exId);
      const response = await startAuthentication({
        optionsJSON: options as never,
      });
      return api.refundVerify(op.id, exId, response);
    });

  if (!op) {
    const chosen = rails.find((r) => r.id === rail);
    return (
      <Screen
        title="Run"
        back={back}
        dock={
          <Button
            onClick={() =>
              guard("start", () => api.startOperation(record.id, rail))
            }
            busy={busy === "start"}
            disabled={!chosen?.available}
            icon={Play}
          >
            Start running
          </Button>
        }
      >
        <p className="ios-lede">
          Tenants pay invoices through a payment provider. Pick one.
        </p>
        {error && <Banner tone="danger">{error}</Banner>}
        <Group
          header="Accept payments through"
          footer="Test mode: no real money moves. Live keys are refused."
        >
          {rails.map((r) => (
            <Row
              key={r.id}
              icon={Banknote}
              tone={r.id === "mock" ? "plain" : "green"}
              title={r.id === "mock" ? "Simulation" : `${r.label} (test)`}
              subtitle={r.available ? r.note : "Not set up on the server"}
              disabled={!r.available}
              onClick={() => setRail(r.id)}
              chevron={false}
              trailing={
                r.id === rail ? (
                  <Check
                    className="ios-check"
                    size={22}
                    strokeWidth={2.6}
                    aria-label="selected"
                  />
                ) : undefined
              }
            />
          ))}
        </Group>
      </Screen>
    );
  }

  const next = op.clock ? addDays(op.clock, 1) : op.startDate;
  const running = op.status === "running";
  const open = op.exceptions.filter((x) => x.status === "open");
  const nameOf = (id: string) => {
    const t = op.tenants.find((x) => x.id === id);
    return t ? `${t.room} · ${t.name}` : id;
  };
  const railName = rails.find((r) => r.id === op.rail)?.label ?? op.rail;

  return (
    <Screen
      title={
        op.clock ? `Day ${dayNumber(op.startDate, op.clock)}` : "Jalankan"
      }
      back={back}
      dock={
        <>
          <Button
            onClick={() => guard("advance", () => api.advance(op.id, next))}
            busy={running || busy === "advance"}
            disabled={busy !== null}
            icon={Play}
          >
            {running
              ? "Rules running…"
              : op.clock
                ? `Run ${dayDate(next)}`
                : `Start ${dayDate(next)}: send invoices`}
          </Button>
          {op.clock && (
            <div className="ios-btn-row">
              <Button
                kind="tinted"
                small
                onClick={() =>
                  guard("advance7", () =>
                    api.advance(op.id, addDays(op.clock!, 7)),
                  )
                }
                disabled={running || busy !== null}
              >
                Skip 7 days
              </Button>
              {op.invoices.length > 0 && (
                <Button
                  kind="tinted"
                  small
                  onClick={() =>
                    guard(
                      "refresh",
                      async () => (await api.refreshOperation(op.id)).operation,
                    )
                  }
                  busy={busy === "refresh"}
                  disabled={busy !== null}
                >
                  Check payments
                </Button>
              )}
              <Button
                kind="tinted"
                small
                onClick={() => {
                  setTenant(op.tenants[0]?.id ?? "");
                  setTransfer(true);
                }}
              >
                Record transfer
              </Button>
            </div>
          )}
        </>
      }
    >
      <p className="ios-lede">
        {op.clock ? `${dayDate(op.clock)} · via ${railName}. ` : ""}Every day
        Reeve runs your approved rules and bills only what those rules
        decide.
      </p>
      {(error || op.error) && (
        <Banner tone="danger" onClose={() => setError(null)}>
          {error ?? op.error}
        </Banner>
      )}

      {op.rulebookId !== record.id && (
        <Group
          header="New rules available"
          footer="Invoices and payments so far stay as they are. The new rules apply from the next day."
        >
          <Row
            title="Switch to the new rules"
            onClick={() => guard("upgrade", () => api.upgradeOperation(op.id))}
            disabled={busy !== null || running}
          />
        </Group>
      )}

      <WhatsAppQueue op={op} onChange={setOp} />

      {open.length > 0 && (
        <Group header="Needs your decision">
          {open.map((x) => (
            <li key={x.id} className="ios-row">
              <div
                className="ios-row__hit"
                style={{
                  flexDirection: "column",
                  alignItems: "stretch",
                  gap: 10,
                }}
              >
                <span className="ios-row__title">{x.text}</span>
                <div className="ios-btn-row">
                  {x.kind === "kpi_alert" ? (
                    <Button
                      kind="tinted"
                      small
                      onClick={() =>
                        guard(`keep-${x.id}`, () => api.keepCredit(op.id, x.id))
                      }
                    >
                      OK, got it
                    </Button>
                  ) : (
                    <>
                      <Button
                        kind="tinted"
                        small
                        onClick={() =>
                          guard(`keep-${x.id}`, () =>
                            api.keepCredit(op.id, x.id),
                          )
                        }
                        disabled={busy !== null}
                      >
                        Keep as credit
                      </Button>
                      <Button
                        small
                        onClick={() => refund(x.id, x.needsPasskey)}
                        busy={busy === `refund-${x.id}`}
                        disabled={busy !== null || (x.needsPasskey && !hasKey)}
                        icon={x.needsPasskey ? ScanFace : undefined}
                      >
                        Refund {rupiah(x.amount)}
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </li>
          ))}
        </Group>
      )}

      {op.invoices.length > 0 && (
        <Group header="Invoices">
          {op.invoices.map((i) => {
            const [word, cls] = PAY[i.status] ?? [i.status, ""];
            return (
              <Row
                key={i.key}
                title={nameOf(i.tenant)}
                subtitle={`${i.kind === "rent" ? "Rent" : "Late fee"} · ${rupiah(i.amount)}`}
                trailing={
                  <span
                    style={{ display: "flex", alignItems: "center", gap: 8 }}
                  >
                    {i.status === "open" && (
                      <Button
                        kind="tinted"
                        small
                        onClick={() =>
                          guard(`pay-${i.invoiceId}`, () =>
                            api.simulatePayment(op.id, i.invoiceId),
                          )
                        }
                        busy={busy === `pay-${i.invoiceId}`}
                        disabled={busy !== null}
                      >
                        Pay (test)
                      </Button>
                    )}
                    {i.payUrl && i.status === "open" ? (
                      <a
                        className="ios-pill ios-pill--wait"
                        href={i.payUrl}
                        target="_blank"
                        rel="noreferrer"
                        aria-label="Open payment page"
                      >
                        <ExternalLink size={14} aria-hidden /> Pay
                      </a>
                    ) : (
                      <span className={`ios-pill ${cls}`}>{word}</span>
                    )}
                  </span>
                }
              />
            );
          })}
        </Group>
      )}

      {op.actions.length > 0 && (
        <Group header="Activity">
          {op.actions
            .slice(-12)
            .reverse()
            .map((a, n) => (
              <Row
                key={n}
                title={`${(isPrepared(a.outcome) && PREPARED_ACTION[a.type]) || ACTION[a.type] || a.type}${a.amount ? ` · ${rupiah(a.amount)}` : ""}`}
                subtitle={`${dayDate(a.date)} · ${nameOf(a.tenant)}`}
                trailing={
                  a.outcome === "blocked" ? (
                    <span className="ios-pill ios-pill--bad">Blocked</span>
                  ) : a.outcome === "logged" ? (
                    <span className="ios-pill">Logged</span>
                  ) : isPrepared(a.outcome) ? (
                    <span className="ios-pill ios-pill--wait">Ready to send</span>
                  ) : undefined
                }
              />
            ))}
        </Group>
      )}

      <CostPanel
        rulebookId={record.id}
        operationId={op.id}
        version={`${op.clock}|${op.actions.length}|${op.status}`}
      />

      <Sheet
        open={transfer}
        onClose={() => setTransfer(false)}
        title="Record a bank transfer"
      >
        <Group footer="For tenants who pay straight into your bank account, not through the payment page.">
          <li className="ios-field">
            <label htmlFor="tf-tenant">Tenant</label>
            <select
              id="tf-tenant"
              value={tenant}
              onChange={(e) => setTenant(e.target.value)}
            >
              {op.tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.room} · {t.name}
                </option>
              ))}
            </select>
          </li>
          <li className="ios-field ios-row">
            <label htmlFor="tf-amount">Amount (Rp)</label>
            <input
              id="tf-amount"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
            />
          </li>
        </Group>
        <Button
          onClick={() =>
            void guard("transfer", () =>
              api.transfer(op.id, tenant, amount),
            ).then(() => setTransfer(false))
          }
          busy={busy === "transfer"}
          disabled={!tenant || amount < 1}
        >
          Record {rupiah(amount || 0)}
        </Button>
      </Sheet>
    </Screen>
  );
}

// ── Any SOP: tool calls on the owner's connected apps ──

function GenericRun({ record, hasKey, onChange, back }: RunProps) {
  const [op, setOp] = useState<GenericOperation | null>(null);
  const { busy, error, setError, guard } = useGuard<GenericOperation>(
    setOp,
    onChange,
  );

  useEffect(() => {
    void api
      .operations()
      .then((list) =>
        setOp(
          (list.find(
            (o) =>
              o.rulebookId === record.id && "kind" in o && o.kind === "generic",
          ) as GenericOperation | undefined) ?? null,
        ),
      );
  }, [record.id]);

  useEffect(() => {
    if (op?.status !== "running") return;
    const t = setInterval(async () => {
      const next = await api.genericOperation(op.id);
      setOp(next);
      if (next.status !== "running") void onChange();
    }, 700);
    return () => clearInterval(t);
  }, [op, onChange]);

  const approve = (hid: string) =>
    guard(`approve-${hid}`, async () => {
      if (!op) return;
      const { options } = await api.heldApproveOptions(op.id, hid);
      const response = await startAuthentication({
        optionsJSON: options as never,
      });
      return api.heldApproveVerify(op.id, hid, response);
    });

  if (!op) {
    return (
      <Screen
        title="Run"
        back={back}
        dock={
          <Button
            onClick={() => guard("start", () => api.startGeneric(record.id))}
            busy={busy === "start"}
            icon={Play}
          >
            Start running
          </Button>
        }
      >
        <div className="ios-hero">
          <span className="ios-hero__mark">
            <Play size={40} strokeWidth={2} aria-hidden />
          </span>
          <h2 className="ios-hero__title">Ready to run</h2>
          <p className="ios-hero__sub">
            Every day Reeve reads your data and sends only what your rules
            decide, through the apps you connected.
          </p>
        </div>
        {error && <Banner tone="danger">{error}</Banner>}
      </Screen>
    );
  }

  const next = op.clock ? addDays(op.clock, 1) : op.startDate;
  const running = op.status === "running";
  const open = op.held.filter((h) => h.status === "open");

  return (
    <Screen
      title={
        op.clock ? `Day ${dayNumber(op.startDate, op.clock)}` : "Jalankan"
      }
      back={back}
      dock={
        <Button
          onClick={() =>
            guard("advance", () => api.advanceGeneric(op.id, next))
          }
          busy={running || busy === "advance"}
          disabled={busy !== null}
          icon={Play}
        >
          {running ? "Rules running…" : `Run ${dayDate(next)}`}
        </Button>
      }
    >
      <p className="ios-lede">
        {op.clock ? `Up to ${dayDate(op.clock)}. ` : ""}Reeve only uses the
        apps your rules name.
      </p>
      {(error || op.error) && (
        <Banner tone="danger" onClose={() => setError(null)}>
          {error ?? op.error}
        </Banner>
      )}

      <WhatsAppQueue op={op} onChange={setOp} />

      {open.length > 0 && (
        <Group header="Needs your decision">
          {open.map((h) => (
            <li key={h.id} className="ios-row">
              <div
                className="ios-row__hit"
                style={{
                  flexDirection: "column",
                  alignItems: "stretch",
                  gap: 10,
                }}
              >
                <span className="ios-row__title">{h.text}</span>
                <div className="ios-btn-row">
                  {h.kind === "approval_request" && (
                    <Button
                      small
                      onClick={() => approve(h.id)}
                      busy={busy === `approve-${h.id}`}
                      disabled={busy !== null || !hasKey}
                      icon={ScanFace}
                    >
                      Send with Face ID
                    </Button>
                  )}
                  <Button
                    kind="tinted"
                    small
                    onClick={() =>
                      guard(`decline-${h.id}`, () =>
                        api.heldDecline(op.id, h.id),
                      )
                    }
                    disabled={busy !== null}
                  >
                    {h.kind === "approval_request"
                      ? "Don't send"
                      : "OK, got it"}
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </Group>
      )}

      {op.sent.length > 0 ? (
        <Group header="Done so far">
          {[...op.sent].reverse().map((a, i) => (
            <Row
              key={i}
              title={`${toolWords(a.tool)}${a.amount !== undefined ? ` · ${rupiah(a.amount)}` : ""}`}
              subtitle={`${dayDate(a.date)} · ${a.key}${a.error ? ` · ${a.error}` : ""}`}
              trailing={
                <span
                  className={`ios-pill ${a.ok ? (a.via === "log" ? "" : a.via === "whatsapp_link" ? "ios-pill--wait" : "ios-pill--ok") : "ios-pill--bad"}`}
                >
                  {a.ok ? (a.via === "log" ? "Logged" : a.via === "whatsapp_link" ? "Ready to send" : "Sent") : "Failed"}
                </span>
              }
            />
          ))}
        </Group>
      ) : (
        op.clock &&
        open.length === 0 && (
          <p className="ios-empty">
            Nothing to do on these days yet.
          </p>
        )
      )}

      <CostPanel
        rulebookId={record.id}
        operationId={op.id}
        version={`${op.clock}|${op.sent.length}|${op.status}`}
      />
    </Screen>
  );
}
