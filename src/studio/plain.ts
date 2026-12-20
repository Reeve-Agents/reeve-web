import type { RuleCard, SimEvent } from "../api";

/** Rule cards in the owner's words: a Shortcuts-style block of "when → do", "never", or "target". */
export interface PlainRule {
  id: string;
  kind: "when" | "never" | "target";
  when: string;
  then: string;
  note?: string;
}

export const rupiah = (n: number) => `Rp${Math.round(n).toLocaleString("id-ID")}`;
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const TOOLS: Record<string, string> = {
  GMAIL_SEND_EMAIL: "Send an email via Gmail",
  TELEGRAM_SEND_MESSAGE: "Send a Telegram message",
  WHATSAPP_SEND_MESSAGE: "Send a WhatsApp message",
  GOOGLESHEETS_VALUES_UPDATE: "Write to Google Sheets",
  GOOGLESHEETS_SPREADSHEETS_VALUES_APPEND: "Add a row in Google Sheets",
  LOG: "Just log it",
};
export const toolWords = (tool: string) => TOOLS[tool] ?? tool.toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

const OPS: Record<string, string> = { lt: "less than", lte: "at most", gt: "more than", gte: "at least", neq: "not" };
function condition(c: { field: string; op: string; value: string | number | null }) {
  const f = c.field.replace(/_/g, " ");
  if (c.op === "days_until_lte") return `${f} is ${c.value} days away or less`;
  if (c.op === "days_since_gte") return `${f} was ${c.value}+ days ago`;
  if (c.op === "empty") return `${f} is still empty`;
  if (c.op === "not_empty") return `${f} is filled in`;
  if (c.op === "eq") return `${f}: ${c.value}`;
  return `${f} ${OPS[c.op] ?? c.op} ${c.value}`;
}
function schedule(s: { every: string; weekday: number | null; day_of_month: number | null }) {
  if (s.every === "week") return `Every ${DAYS[s.weekday ?? 0]}`;
  if (s.every === "month") return `Every month on day ${s.day_of_month}`;
  return "Every day";
}

export function plainRule(c: RuleCard): PlainRule {
  const id = c.id;
  switch (c.type) {
    case "invoice_schedule":
      return { id, kind: "when", when: `Day ${c.day_of_month} of every month`, then: "Send the rent invoice to every tenant" };
    case "reminder":
      return { id, kind: "when", when: `Still unpaid ${c.days_after_due.map((d) => `${d}`).join(" and ")} days after the due date`, then: "Send a reminder" };
    case "late_fee":
      return {
        id,
        kind: "when",
        when: `Still not paid in full ${c.days_after_due} days after the due date`,
        then: `Add a ${c.percent}% late fee on ${c.basis === "rent" ? "the rent" : "the balance due"}`,
        note: c.tenure_grace ? `Tenants of ${c.tenure_grace.min_months}+ months get ${c.tenure_grace.extra_days} extra days` : undefined,
      };
    case "notice":
      return { id, kind: "when", when: `Still not paid in full ${c.days_after_due} days after the due date`, then: "Send a notice to vacate" };
    case "overpayment":
      return { id, kind: "when", when: "A tenant overpays", then: c.policy === "credit_next_invoice" ? "Credit it to the next invoice" : "Refund it after you approve" };
    case "max_fee":
      return { id, kind: "never", when: "Never", then: `Total late fees above ${c.max_percent_of_rent}% of the rent` };
    case "approval_threshold":
      return { id, kind: "never", when: "Not without your approval", then: `Refunds above ${rupiah(c.refund_above)}` };
    case "revenue_target":
      return { id, kind: "target", when: `Target ${rupiah(c.monthly_target)} per month`, then: `Checked on day ${c.alert_day}; you are told if it falls short` };
    case "reorder_point":
      return { id, kind: "when", when: `Stock on shelf plus on order below ${c.below_units}`, then: `Order from Supplier ${c.supplier} up to ${c.order_up_to_units}` };
    case "supplier_fallback":
      return { id, kind: "when", when: `Supplier ${c.late_days} days late`, then: `Move the order to Supplier ${c.backup_supplier}` };
    case "expiry_markdown":
      return { id, kind: "when", when: `${c.days_before_expiry} days before expiry`, then: `${c.percent}% off` };
    case "slow_mover_stop":
      return { id, kind: "when", when: `No sales for ${c.no_sale_days} days`, then: "Stop reordering" };
    case "po_approval_threshold":
      return { id, kind: "never", when: "Not without your approval", then: `Orders above ${rupiah(c.po_above)}` };
    case "markdown_floor":
      return { id, kind: "never", when: "Never", then: "Discount below cost price" };
    case "expiring_value_limit":
      return { id, kind: "target", when: `Stock close to expiry at most ${rupiah(c.max_value)}`, then: `Checked every ${DAYS[c.check_weekday] ?? "week"} for the next ${c.window_days} days` };
    case "generic_rule":
      return {
        id,
        kind: "when",
        when: [schedule(c.schedule), ...c.conditions.map(condition)].join(c.match === "any" ? ", or " : ", "),
        then: toolWords(c.action.tool),
        note: c.once_per_record ? "Only once per record" : undefined,
      };
    case "generic_never":
      return { id, kind: "never", when: "Never", then: `${c.tool === "*" ? "Send anything" : toolWords(c.tool)} if ${c.conditions.map(condition).join(" and ")}` };
    case "generic_approval":
      return { id, kind: "never", when: "Not without your approval", then: `${c.tool === "*" ? "Any action" : toolWords(c.tool)} above ${rupiah(c.amount_above)}` };
    case "generic_kpi":
      return {
        id,
        kind: "target",
        when: `${c.aggregate === "sum" ? `Total ${c.field?.replace(/_/g, " ")}` : "Record count"} ${c.alert_if === "above" ? "above" : "below"} ${c.aggregate === "sum" ? rupiah(c.threshold) : c.threshold}`,
        then: `${schedule(c.schedule)}; you are told`,
      };
  }
}

/** Simulation totals, in words, for the practice month. */
export function monthWords(summary: Record<string, number>): { label: string; value: string }[] {
  const money = new Set(["invoiced", "collected", "fees", "credits", "purchase_value", "writeoff_value", "sales"]);
  const words: Record<string, string> = {
    invoiced: "Invoiced",
    collected: "Collected",
    fees: "Late fees",
    credits: "Tenant credit",
    kpi_alerts: "Target alerts",
    refund_requests: "Refund requests",
    sales: "Sales",
    purchase_orders: "Supplier orders",
    purchase_value: "Order value",
    approval_requests: "Waiting for your approval",
    supplier_switches: "Supplier switches",
    markdowns: "Expiry discounts",
    writeoff_value: "Written off",
    stockouts: "Stockouts",
    records: "Records",
    actions: "Actions",
    blocked: "Stopped by a never rule",
  };
  return Object.entries(summary)
    .filter(([k]) => words[k])
    .map(([k, v]) => ({ label: words[k]!, value: money.has(k) ? rupiah(v) : String(v) }));
}

const EVENT: Partial<Record<SimEvent["type"], string>> = {
  invoice: "Invoice sent",
  reminder: "Reminder sent",
  late_fee: "Late fee added",
  notice: "Notice sent",
  payment: "Payment received",
  credit: "Overpayment credited",
  refund_request: "Refund approval requested",
  kpi_alert: "Target missed",
  po_created: "Supplier order placed",
  po_approval_request: "Order waiting for your approval",
  po_received: "Goods received",
  supplier_switched: "Supplier switched",
  stockout: "Out of stock",
  markdown: "Expiry discount",
  writeoff: "Written off",
  reorder_stopped: "Reordering stopped",
  action: "Action",
  approval_request: "Waiting for your approval",
  blocked: "Stopped by a never rule",
};

/** One simulated or real event as a short line for an activity list. */
export function eventWords(e: Pick<SimEvent, "type" | "tool" | "amount">): string {
  const base = e.type === "action" && e.tool ? toolWords(e.tool) : (EVENT[e.type] ?? e.type);
  return e.amount ? `${base} · ${rupiah(e.amount)}` : base;
}

export const dayDate = (date: string) => new Date(`${date.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
export const longDate = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
