import "../studio/studio.css";
import "./auth.css";
import { KeyRound, LogOut, Mail, MailCheck, ScanFace } from "lucide-react";
import { useEffect, useState } from "react";
import { Banner, Button, Group, Row, Screen } from "../studio/ui";
import { auth, type Account } from "./session";

/** ?view=akun: who is signed in, this device's passkey, the backup email, and signing out. */
export function AccountPage() {
  const [account, setAccount] = useState<Account | null>(null);
  const [emailLogin, setEmailLogin] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [email, setEmail] = useState("");

  useEffect(() => {
    void auth.me().then((r) => {
      setAccount(r.account);
      setEmailLogin(r.emailLogin);
    });
  }, []);

  const act = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="ios">
      <div className="ios-shell">
        <Screen title="Account" back={{ label: "Reeve", onClick: () => window.location.assign("/?view=studio") }}>
          {error && (
            <Banner tone="danger" onClose={() => setError(null)}>
              {error}
            </Banner>
          )}
          {notice && <Banner tone="info">{notice}</Banner>}

          <Group header="Sign-in">
            <Row icon={KeyRound} tone="lime" title="Passkey" subtitle="Face ID, fingerprint or PIN to sign in and approve" value={account ? String(account.passkeys) : "…"} />
            <Row icon={Mail} tone="blue" title="Backup email" subtitle={account?.email ?? "None yet. Used when a passkey is not available."} />
          </Group>

          <Button
            kind="tinted"
            icon={ScanFace}
            busy={busy === "passkey"}
            disabled={busy !== null}
            onClick={() =>
              void act("passkey", async () => {
                setAccount(await auth.createPasskey());
                setNotice("A passkey for this device has been added.");
              })
            }
          >
            Add a passkey on this device
          </Button>

          {emailLogin && !account?.email && (
            <>
              <Group header="Add a backup email" footer="We send a one-time link. Once opened, this email can be used to sign in.">
                <li className="ios-field">
                  <label htmlFor="acct-email">Email</label>
                  <input id="acct-email" type="email" inputMode="email" autoComplete="email" placeholder="name@business.com" value={email} onChange={(e) => setEmail(e.target.value)} />
                </li>
              </Group>
              <Button
                kind="plain"
                icon={MailCheck}
                busy={busy === "email"}
                disabled={busy !== null || !email.includes("@")}
                onClick={() =>
                  void act("email", async () => {
                    await auth.sendEmailLink(email);
                    setNotice(`Link sent to ${email.trim().toLowerCase()}. Open it on this device to connect it.`);
                  })
                }
              >
                Send link
              </Button>
            </>
          )}

          <Button
            kind="danger"
            icon={LogOut}
            busy={busy === "out"}
            disabled={busy !== null}
            onClick={() =>
              void act("out", async () => {
                await auth.signOut();
                window.location.assign("/?view=masuk");
              })
            }
          >
            Sign out
          </Button>
        </Screen>
      </div>
    </div>
  );
}
