import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { api, type GenericOperation, type PreparedMessage, type RentOperation } from "../api";
import { Banner, Button, Group } from "./ui";

/**
 * Messages Reeve wrote for the owner to send from their own WhatsApp. Reeve sends nothing on WhatsApp: the owner
 * opens the link, presses send in WhatsApp, then marks the message here. "Terkirim" is the owner's word.
 */

const KIND: Record<PreparedMessage["kind"], string> = {
  bill: "Tagihan",
  late_fee: "Denda",
  reminder: "Pengingat",
  notice: "Surat peringatan",
  purchase_order: "Pesanan barang",
};

/** A purchase order names a supplier and an item; the rest name a person and a room. */
const who = (m: PreparedMessage) => (m.kind === "purchase_order" ? `${m.name} · ${m.room}` : `${m.room} · ${m.name}`);
const when = (iso: string) => new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function WhatsAppQueue<T extends RentOperation | GenericOperation>({ op, onChange }: { op: T; onChange: (next: T) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const all = op.prepared ?? [];
  const waiting = all.filter((m) => m.status === "prepared");
  const done = all
    .filter((m) => m.status === "sent_by_owner")
    .sort((a, b) => (b.sentAt ?? "").localeCompare(a.sentAt ?? ""))
    .slice(0, 5);
  if (all.length === 0) return null;

  const mark = async (m: PreparedMessage) => {
    setBusy(m.id);
    setError(null);
    try {
      onChange((await api.markMessageSent(op.id, m.id)).operation as T);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      {waiting.length > 0 && (
        <Group
          header="Siap dikirim lewat WhatsApp"
          footer="Reeve tidak mengirim apa pun lewat WhatsApp. Buka WhatsApp, tekan kirim sendiri, lalu tandai terkirim."
        >
          {waiting.map((m) => (
            <li key={m.id} className="ios-row">
              <div className="ios-row__hit ios-row__hit--stack">
                <span className="ios-row__text">
                  <span className="ios-row__title">{who(m)}</span>
                  <span className="ios-row__subtitle">
                    {KIND[m.kind]} · +{m.to}
                  </span>
                </span>
                <span className="ios-preview">{m.text}</span>
                <div className="ios-btn-row">
                  <a className="ios-btn ios-btn--filled ios-btn--small" href={m.url} target="_blank" rel="noopener noreferrer">
                    <MessageCircle size={16} strokeWidth={2.3} aria-hidden />
                    <span>Buka WhatsApp</span>
                  </a>
                  <Button kind="tinted" small onClick={() => void mark(m)} busy={busy === m.id} disabled={busy !== null}>
                    Tandai terkirim
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </Group>
      )}
      {error && (
        <Banner tone="danger" onClose={() => setError(null)}>
          {error}
        </Banner>
      )}
      {done.length > 0 && (
        <Group header="Sudah kamu tandai terkirim" footer="Reeve tidak bisa melihat WhatsApp: ini catatan dari kamu.">
          {done.map((m) => (
            <li key={m.id} className="ios-row">
              <div className="ios-row__hit">
                <span className="ios-row__text">
                  <span className="ios-row__title">{who(m)}</span>
                  <span className="ios-row__subtitle">
                    {KIND[m.kind]}
                    {m.sentAt ? ` · ${when(m.sentAt)}` : ""}
                  </span>
                </span>
                <span className="ios-pill ios-pill--ok">Dikirim olehmu</span>
              </div>
            </li>
          ))}
        </Group>
      )}
    </>
  );
}
