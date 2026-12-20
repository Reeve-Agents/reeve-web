import { useEffect, useState } from "react";
import { api, type UsageSummary, type UsageTotals } from "../api";
import { Group, Row } from "./ui";

/**
 * "Biaya AI": what the model calls cost, in measured numbers only. Tokens are what the model provider reported,
 * the price is the provider's list price, the Rupiah figure is one stated exchange rate. No estimate, no
 * comparison with anything Reeve did not do.
 */

const nf = (n: number, max = 0) => n.toLocaleString("id-ID", { maximumFractionDigits: max });
/** Sub-rupiah amounts keep their decimals instead of rounding to nothing. */
export const rupiahCost = (n: number) => (n === 0 ? "Rp0" : n < 1 ? `Rp${nf(n, 2)}` : n < 100 ? `Rp${nf(n, 1)}` : `Rp${nf(n)}`);
const dollars = (n: number) => `$${n.toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: n < 0.01 ? 5 : 4 })}`;
const tokens = (t: UsageTotals) => `${nf(t.inputTokens + t.cacheWriteTokens + t.cacheReadTokens)} token masuk, ${nf(t.outputTokens)} keluar`;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** The cost of a set of calls, or why there is none to show. */
function costWords(t: UsageTotals): string {
  if (t.calls === 0) return t.sampleCalls > 0 ? "Rp0" : "-";
  if (t.unpricedCalls === t.calls) return "tidak diketahui";
  return rupiahCost(t.idr);
}

function detail(t: UsageTotals, none: string): string {
  if (t.calls === 0) return t.sampleCalls > 0 ? "Memakai contoh offline: tanpa model, tanpa biaya." : none;
  const unknown = t.unpricedCalls > 0 ? ` · ${t.unpricedCalls} panggilan dari model tanpa harga yang dikenal (biayanya tidak diketahui)` : "";
  return `${t.calls} panggilan · ${tokens(t)} · ${dollars(t.usd)}${unknown}`;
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
  const rateWords = `Rp${nf(rate.usdIdr)} per USD (${rate.source === "JISDOR BI" ? "JISDOR BI" : "kurs yang diatur di server"}${rate.asOf ? `, ${day(rate.asOf)}` : ""})`;

  return (
    <Group
      header="Biaya AI"
      footer={`Kurs ${rateWords}. Dihitung dari token yang dilaporkan penyedia model dan daftar harga Claude per ${day(rulebook.prices.checked)}.${unknownCalls > 0 ? " Model tanpa harga yang dikenal tidak dihitung biayanya." : ""}`}
    >
      <Row title="Menyusun aturan (sekali)" subtitle={detail(compile, "Belum ada panggilan AI.")} value={costWords(compile)} />
      {run && (
        <>
          <Row title="Menjalankan, bulan ini" subtitle={detail(run.thisMonth, "Tidak ada panggilan AI bulan ini.")} value={costWords(run.thisMonth)} />
          <Row title={`${nf(run.deterministicSteps)} langkah dijalankan kode, ${nf(run.total.calls)} panggilan AI`} subtitle="Langkah kode: tagihan, pesan, saldo dan catatan yang diputuskan aturanmu tanpa model." />
        </>
      )}
    </Group>
  );
}
