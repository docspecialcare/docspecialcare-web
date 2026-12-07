"use client";
// Who is signed in, how their transactions get signed, and their encryption key.
//
// Wallet mode: Freighter signs every transaction. The encryption key is derived
// from a Freighter signature over a fixed message, so it is the same on every
// device; it is cached in this browser so the user isn't asked on every visit.
//
// Demo mode (testnet only): the browser builds and simulates transactions as a
// demo persona and the server signs them (see app/api/demo/sign).
import type { AssembledTransaction } from "@stellar/stellar-sdk/contract";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import {
  careReader,
  createCareClient,
  demoKeypair,
  explainError,
  exportSecret,
  HttpRecordStore,
  importSecret,
  keyDerivationMessage,
  keypairFromSignature,
  signatureBytes,
  submitTx,
  type CareClient,
  type CareReader,
  type EncryptionKeypair,
} from "@docspecialcare/sdk";

import { NETWORK } from "@/lib/config";

export type ActivityItem = { label: string; hash?: string; error?: string; at: number };
type Mode = "wallet" | "demo";

type SignTx = (xdr: string, opts?: { networkPassphrase?: string; address?: string }) => Promise<{ signedTxXdr: string; signerAddress?: string }>;

type Session = {
  ready: boolean;
  account: string | null;
  mode: Mode | null;
  keypair: EncryptionKeypair | null;
  care: CareClient;
  reader: CareReader;
  store: HttpRecordStore;
  activity: ActivityItem[];
  /** Builds, signs and sends a contract call, logging it in the activity list. */
  run: <T>(label: string, build: (care: CareClient) => Promise<AssembledTransaction<T>>) => Promise<unknown>;
  connectWallet: () => Promise<void>;
  unlockKey: () => Promise<void>;
  startDemo: (address: string) => void;
  signOut: () => void;
};

const Ctx = createContext<Session | null>(null);
const LS_SESSION = "dsc:session";
const LS_KEY = (a: string) => `dsc:enc:${a}`;

async function freighter() {
  return import("@stellar/freighter-api");
}

function check<T extends { error?: unknown }>(r: T): T {
  if (r.error) {
    const e = r.error as { message?: string };
    throw new Error(e.message || String(r.error));
  }
  return r;
}

const freighterSign =
  (address: string): SignTx =>
  async (xdr) => {
    const f = await freighter();
    const r = check(await f.signTransaction(xdr, { networkPassphrase: NETWORK.networkPassphrase, address }));
    return { signedTxXdr: r.signedTxXdr, signerAddress: r.signerAddress };
  };

const demoSign: SignTx = async (xdr) => {
  const res = await fetch("/api/demo/sign", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ xdr }),
  });
  const j = (await res.json()) as { signedTxXdr?: string; error?: string };
  if (!res.ok || !j.signedTxXdr) throw new Error(j.error || "Demo signing failed");
  return { signedTxXdr: j.signedTxXdr };
};

async function deriveWalletKey(address: string): Promise<EncryptionKeypair> {
  const f = await freighter();
  const r = check(await f.signMessage(keyDerivationMessage(address, NETWORK.contractId), {
    address,
    networkPassphrase: NETWORK.networkPassphrase,
  }));
  const kp = await keypairFromSignature(signatureBytes(r.signedMessage as string | Uint8Array | null));
  localStorage.setItem(LS_KEY(address), exportSecret(kp));
  return kp;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [account, setAccount] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [keypair, setKeypair] = useState<EncryptionKeypair | null>(null);
  const [activity, setActivity] = useState<ActivityItem[]>([]);

  // restore the previous session
  useEffect(() => {
    (async () => {
      try {
        const saved = JSON.parse(localStorage.getItem(LS_SESSION) || "null") as { account: string; mode: Mode } | null;
        if (!saved) return;
        if (saved.mode === "wallet") {
          const f = await freighter();
          const allowed = await f.isAllowed();
          const { address } = await f.getAddress();
          if (!allowed.isAllowed || address !== saved.account) return localStorage.removeItem(LS_SESSION);
          const cached = localStorage.getItem(LS_KEY(address));
          setKeypair(cached ? importSecret(cached) : null);
        } else {
          setKeypair(await demoKeypair(saved.account));
        }
        setAccount(saved.account);
        setMode(saved.mode);
      } catch {
        localStorage.removeItem(LS_SESSION);
      } finally {
        setReady(true);
      }
    })();
  }, []);

  const care = useMemo(
    () =>
      createCareClient({
        network: NETWORK,
        publicKey: account ?? undefined,
        signTransaction: account ? (mode === "demo" ? demoSign : freighterSign(account)) : undefined,
      }),
    [account, mode],
  );
  const reader = useMemo(() => careReader(care), [care]);
  const store = useMemo(() => new HttpRecordStore({ baseUrl: "/api" }), []);

  const log = (i: ActivityItem) => setActivity((a) => [i, ...a].slice(0, 30));

  const run = useCallback<Session["run"]>(
    async (label, build) => {
      try {
        const { result, hash } = await submitTx(build(care));
        log({ label, hash, at: Date.now() });
        return result;
      } catch (e) {
        const msg = explainError(e);
        log({ label, error: msg, at: Date.now() });
        throw new Error(msg);
      }
    },
    [care],
  );

  const begin = (address: string, m: Mode, kp: EncryptionKeypair | null) => {
    localStorage.setItem(LS_SESSION, JSON.stringify({ account: address, mode: m }));
    setActivity([]);
    setAccount(address);
    setMode(m);
    setKeypair(kp);
  };

  const value: Session = {
    ready,
    account,
    mode,
    keypair,
    care,
    reader,
    store,
    activity,
    run,
    connectWallet: async () => {
      const f = await freighter();
      const conn = await f.isConnected();
      if (!conn.isConnected) throw new Error("Freighter is not installed. Get it at freighter.app, then reload this page.");
      const { address } = check(await f.requestAccess());
      const net = check(await f.getNetworkDetails());
      if (net.networkPassphrase !== NETWORK.networkPassphrase) {
        throw new Error(`Freighter is on ${net.network}. Switch it to ${NETWORK.name} and try again.`);
      }
      const cached = localStorage.getItem(LS_KEY(address));
      begin(address, "wallet", cached ? importSecret(cached) : await deriveWalletKey(address));
    },
    unlockKey: async () => {
      if (account && mode === "wallet") setKeypair(await deriveWalletKey(account));
    },
    startDemo: (address) => {
      demoKeypair(address).then((kp) => begin(address, "demo", kp));
    },
    signOut: () => {
      // Forget this device: drop the cached key so the next sign-in asks for a
      // signature again. Demo personas derive their key from a public address,
      // so there is nothing cached for them.
      if (mode === "wallet" && account) localStorage.removeItem(LS_KEY(account));
      localStorage.removeItem(LS_SESSION);
      setAccount(null);
      setMode(null);
      setKeypair(null);
      setActivity([]);
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}
