import { useState, type FormEvent } from "react";
import { api, ApiError } from "../lib/api";
import { navigate } from "../lib/router";
import { Button, Modal, TextField } from "./ui";

/** "Prove it's yours" popup. A name match is never proof, so opening a found card needs the sender's claim code. */
export default function ClaimModal({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const claim = async (e: FormEvent) => {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      const r = await api<{ ref: string }>("/api/claim", { method: "POST", body: { code } });
      onClose();
      navigate(`/gift/${r.ref}`);
    } catch (x) { setErr(x instanceof ApiError ? x.message : "Couldn't check that code."); }
    finally { setBusy(false); }
  };
  return (
    <Modal title="Prove it's yours" onClose={onClose}>
      <p className="text-ink/75">A keyword match isn't proof this letter is meant for you. To open it, use one of these:</p>
      <ul className="list-disc space-y-1 pl-5">
        <li>A claim code from the sender (enter it below).</li>
        <li>The private link the sender gave you.</li>
        <li>The Psst! account the gift was sent to.</li>
      </ul>
      <form onSubmit={claim} className="space-y-3" noValidate>
        <TextField label="Claim code" value={code} onChange={(e) => setCode(e.target.value)} error={err} autoComplete="off" placeholder="PSST-XXXX-XXXX" />
        <div className="flex gap-3">
          <Button type="submit" disabled={busy || !code.trim()}>{busy ? "Checking…" : "Claim"}</Button>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Modal>
  );
}
