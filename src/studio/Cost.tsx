import { useEffect, useState } from "react";
import { api, type UsageSummary, type UsageTotals } from "../api";
import { Group, Row } from "./ui";

/**
 * "AI cost": what the model calls cost, in measured numbers only. Tokens are what the model provider reported,
 * the price is the provider's list price, the Rupiah figure is one stated exchange rate. No estimate, no
 * comparison with anything Reeve did not do.
 */

const nf = (n: number, max = 0) => n.toLocaleString("id-ID", { maximumFractionDigits: max });
/** Sub-rupiah amounts keep their decimals instead of rounding to nothing. */
export const rupiahCost = (n: number) => (n === 0 ? "Rp0" : n < 1 ? `Rp${nf(n, 2)}` : n < 100 ? `Rp${nf(n, 1)}` : `Rp${nf(n)}`);
const dollars = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: n < 0.01 ? 5 : 4 })}`;
const tokens = (t: UsageTotals) => `${nf(t.inputTokens + t.cacheWriteTokens + t.cacheReadTokens)} input tokens, ${nf(t.outputTokens)} output tokens`;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** The cost of a set of calls, or why there is none to show. */
function costWords(t: UsageTotals): string {
  if (t.calls === 0) return t.sampleCalls > 0 ? "Rp0" : "-";
  if (t.unpricedCalls === t.calls) return "unknown";
  return rupiahCost(t.idr);
}

function detail(t: UsageTotals, none: string): string {
  if (t.calls === 0) return t.sampleCalls > 0 ? "Using an offline example: no model, no cost." : none;
  const unknown = t.unpricedCalls > 0 ? ` · ${t.unpricedCalls} calls to models without known prices (cost unknown)` : "";
  return `${t.calls} calls · ${tokens(t)} · ${dollars(t.usd)}${unknown}`;
}

export function CostPanel({ rulebookId, operationId, version }: { rulebookId: string; operationId?: string; /** Changes whenever the run moves on, so the numbers are read again. */ version?: unknown }) {
  const [rulebook, setRulebook] = useState<UsageSummary | null>(null);
  const [run, setRun] = useState<UsageSummary | null>(null);

  useEffect(() => {
    let live = true;
    void Promise.all([api.usage({ rulebookId }), operationId ? api.usage({ operationId }) : Promise.resolve(null)])
      .then(([a, b]) => {
        if (!live) return;
        setRulebook(a);
        setRun(b);
      })
      .catch(() => {
        // The meter is extra: if it cannot be read, the studio carries on without it.
        if (live) setRulebook(null);
      });
    return () => {
      live = false;
    };
  }, [rulebookId, operationId, version]);

  if (!rulebook) return null;
  const compile = rulebook.byPhase.builder_compile;
  const unknownCalls = rulebook.total.unpricedCalls + (run?.total.unpricedCalls ?? 0);
  const rate = rulebook.rate;
  const rateWords = `Rp${nf(rate.usdIdr)} per USD (${rate.source === "JISDOR BI" ? "JISDOR BI" : "server-configured rate"}${rate.asOf ? `, ${day(rate.asOf)}` : ""})`;

  return (
    <Group
      header="AI cost"
      footer={`Exchange rate: ${rateWords}. Calculated from provider-reported tokens and Claude list prices as of ${day(rulebook.prices.checked)}.${unknownCalls > 0 ? " Models without known prices are excluded from the cost." : ""}`}
    >
      <Row title="Compile rules (once)" subtitle={detail(compile, "No AI calls yet.")} value={costWords(compile)} />
      {run && (
        <>
          <Row title="Running, this month" subtitle={detail(run.thisMonth, "No AI calls this month.")} value={costWords(run.thisMonth)} />
          <Row title={`${nf(run.deterministicSteps)} steps run by code, ${nf(run.total.calls)} AI calls`} subtitle="Code steps: bills, messages, balances and records decided by your rules without a model." />
        </>
      )}
    </Group>
  );
}
