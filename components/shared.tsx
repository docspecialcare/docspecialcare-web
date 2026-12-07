"use client";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  openMessage,
  read,
  readRecord,
  sealMessage,
  videoRoomName,
  type Consultation,
  type Provider,
} from "@docspecialcare/sdk";

import { when, type RecordBody } from "@/lib/format";

import { useSession } from "./session";
import { Btn, Modal, inputCls } from "./ui";

/** Newest-first page size for the `*_for` views (the contract caps pages at 50). */
export const PAGE = 50;

/**
 * Loads data with `fn` whenever any value in `deps` changes (shallow compare),
 * and exposes `reload` for refreshing after a transaction.
 */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [seen, setSeen] = useState({ deps, version: 0 });
  if (seen.deps.length !== deps.length || seen.deps.some((d, i) => !Object.is(d, deps[i]))) {
    setSeen({ deps, version: seen.version + 1 }); // adjust state during render when inputs change
  }
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });
  const reload = useCallback(async () => {
    try {
      setData(await fnRef.current());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoaded(true);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload, seen.version]);
  return { data, error, loaded, reload };
}

/** Name lookup over the provider directory, falling back to a short address. */
export function useNames(providers: Provider[]) {
  const byId = Object.fromEntries(providers.map((p) => [p.account, p])) as Record<string, Provider | undefined>;
  return { byId, name: (id: string) => byId[id]?.name || `${id.slice(0, 5)}…${id.slice(-4)}` };
}

/** Decrypts and shows a record the current user is allowed to read. */
export function RecordButton({ id, label = "View" }: { id: string; label?: string }) {
  const { account, keypair, reader, store } = useSession();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<{ body?: RecordBody; verified?: boolean; err?: string }>({});
  const show = async () => {
    setOpen(true);
    setState({});
    try {
      if (!account || !keypair) throw new Error("Unlock your encryption key first.");
      const r = await readRecord<RecordBody>({ reader, store, id, account, keypair });
      setState({ body: r.body, verified: r.verified });
    } catch (e) {
      setState({ err: e instanceof Error ? e.message : String(e) });
    }
  };
  return (
    <>
      <Btn variant="ghost" onClick={show}>
        🔒 {label}
      </Btn>
      <Modal open={open} onClose={() => setOpen(false)} title={state.body?.title || "Encrypted record"}>
        {!state.body && !state.err && <p className="text-sm text-slate-500">Decrypting in your browser…</p>}
        {state.err && <p className="text-sm text-rose-700">{state.err}</p>}
        {state.body && <RecordBodyView body={state.body} verified={!!state.verified} id={id} />}
      </Modal>
    </>
  );
}

function RecordBodyView({ body, verified, id }: { body: RecordBody; verified: boolean; id: string }) {
  const href = body.attachment ? `data:${body.attachment.mime};base64,${body.attachment.dataB64}` : "";
  return (
    <div className="space-y-3 text-sm text-slate-800">
      <p className={`rounded-lg px-3 py-2 text-xs ${verified ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
        {verified
          ? "✓ Integrity verified: the ciphertext matches the sha-256 hash stored on Stellar."
          : "⚠ The ciphertext does not match the hash stored on Stellar."}{" "}
        <span className="font-mono">{id}</span>
      </p>
      {body.text && <p className="whitespace-pre-wrap">{body.text}</p>}
      {!!body.tests?.length && (
        <div>
          <p className="mb-1 text-xs font-medium text-slate-500">Tests ordered</p>
          <ul className="list-inside list-disc">
            {body.tests.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      )}
      {!!body.medications?.length && (
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-slate-500">
            <tr>
              <th className="py-1">Medication</th>
              <th>Dose</th>
              <th>Frequency</th>
              <th>Days</th>
            </tr>
          </thead>
          <tbody>
            {body.medications.map((m, i) => (
              <tr key={i} className="border-t border-slate-100">
                <td className="py-1 font-medium">{m.name}</td>
                <td>{m.dose}</td>
                <td>{m.frequency}</td>
                <td>{m.days}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {body.attachment && (
        <div className="space-y-2">
          {body.attachment.mime.startsWith("image/") && (
            // eslint-disable-next-line @next/next/no-img-element
            <img alt={body.attachment.name} className="max-h-72 rounded-lg border" src={href} />
          )}
          <a className="inline-block text-teal-700 underline" download={body.attachment.name} href={href}>
            Download {body.attachment.name}
          </a>
        </div>
      )}
    </div>
  );
}

type Msg = { from: string; text: string; at: number };

/** Encrypted chat + private video room for one consultation. */
export function ConsultRoom({ c, otherName, onClose }: { c: Consultation; otherName: string; onClose: () => void }) {
  const { account, keypair, care } = useSession();
  const other = account === c.patient ? c.provider : c.patient;
  const [otherPub, setOtherPub] = useState<Uint8Array | null>(null);
  const [room, setRoom] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!keypair) return;
    read(care.get_encryption_key({ account: other }))
      .then(async (p) => {
        if (!p) throw new Error(`${otherName} hasn't activated secure messaging yet.`);
        setOtherPub(p);
        setRoom(await videoRoomName(c.id, keypair, p));
      })
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
  }, [other, otherName, keypair, care, c.id]);

  useEffect(() => {
    if (!otherPub || !keypair) return;
    let alive = true;
    const poll = async () => {
      const r = await fetch(`/api/chat/${c.id}`).catch(() => null);
      if (!r?.ok || !alive) return;
      const list = (await r.json()) as { from: string; box: string; nonce: string; at: number }[];
      // Both sides use the same x25519 pair, so either party's messages open with the other's public key.
      setMsgs(list.map((m) => ({ from: m.from, at: m.at, text: openMessage(m, keypair, otherPub) ?? "🔒 (could not decrypt)" })));
    };
    void poll();
    const t = setInterval(poll, 3000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [otherPub, keypair, c.id]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs.length]);

  const send = async () => {
    const t = text.trim();
    if (!t || !otherPub || !keypair || !account) return;
    const m = sealMessage(t, keypair, otherPub);
    const r = await fetch(`/api/chat/${c.id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ from: account, ...m }),
    });
    if (!r.ok) throw new Error(((await r.json()) as { error?: string }).error || "Send failed");
    setText("");
    setMsgs((l) => [...l, { from: account, text: t, at: Date.now() }]);
  };

  return (
    <Modal open onClose={onClose} title={`Consultation #${c.id} · ${when(c.slot_start)}`}>
      {err && <p className="mb-3 text-sm text-rose-700">{err}</p>}
      {room && (
        <a
          href={`https://meet.jit.si/${room}`}
          target="_blank"
          rel="noreferrer"
          className="mb-4 flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-3 py-2 text-sm font-medium text-white hover:bg-teal-800"
        >
          🎥 Join private video call
        </a>
      )}
      <p className="mb-2 text-xs text-slate-500">Messages are end-to-end encrypted between you and {otherName}.</p>
      <div className="mb-3 h-64 space-y-2 overflow-y-auto rounded-lg bg-slate-50 p-3">
        {msgs.length === 0 && <p className="text-center text-xs text-slate-400">No messages yet.</p>}
        {msgs.map((m, i) => (
          <div key={i} className={`flex ${m.from === account ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${
                m.from === account ? "bg-teal-700 text-white" : "bg-white text-slate-800 ring-1 ring-slate-200"
              }`}
            >
              {m.text}
            </div>
          </div>
        ))}
        <div ref={bottom} />
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          send().catch((x: unknown) => setErr(x instanceof Error ? x.message : String(x)));
        }}
      >
        <input className={inputCls} value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message…" disabled={!otherPub} />
        <Btn type="submit" disabled={!otherPub}>
          Send
        </Btn>
      </form>
    </Modal>
  );
}
