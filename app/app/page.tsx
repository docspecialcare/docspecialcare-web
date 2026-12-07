"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

import { bytesEqual, read, Role, type Provider } from "@docspecialcare/sdk";
import { rpc } from "@stellar/stellar-sdk";

import { ClinicianDashboard } from "@/components/clinician";
import { LabDashboard, PharmacyDashboard, RegisterProvider } from "@/components/partners";
import { PatientDashboard } from "@/components/patient";
import { SessionProvider, useSession } from "@/components/session";
import { useLoad } from "@/components/shared";
import { Acc, Btn, Card, Modal, TxLink } from "@/components/ui";
import { DEMO_PERSONAS, IS_TESTNET, NETWORK, PROJECT_LINKS } from "@/lib/config";
import { roleName } from "@/lib/format";

export default function AppPage() {
  return (
    <SessionProvider>
      <Shell />
    </SessionProvider>
  );
}

function Shell() {
  const { ready, account, mode, signOut } = useSession();
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-teal-700 text-sm text-white">✚</span>
            DocSpecialCare
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-amber-800">{NETWORK.name}</span>
          </Link>
          <nav className="ml-auto hidden items-center gap-4 text-sm text-slate-500 md:flex">
            {PROJECT_LINKS.filter((l) => l.label !== "Roadmap").map((l) => (
              <a key={l.label} href={l.href} className="hover:text-slate-900">
                {l.label}
              </a>
            ))}
          </nav>
          {account && (
            <div className="flex items-center gap-3">
              <span className="hidden text-xs text-slate-500 sm:inline">
                {mode === "demo" ? "Demo persona" : "Freighter"} · <Acc id={account} />
              </span>
              <Btn
                variant="ghost"
                onClick={signOut}
                title="Sign out and forget this device: the cached encryption key is removed, so next time you'll sign once to unlock it again."
              >
                Sign out
              </Btn>
            </div>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        {!ready ? <p className="text-sm text-slate-500">Loading…</p> : account ? <Dashboard key={account} /> : <Login />}
      </main>
    </div>
  );
}

function Login() {
  const { connectWallet, startDemo } = useSession();
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="mx-auto grid max-w-3xl gap-5 py-6 sm:grid-cols-2">
      <Card title="Use your wallet">
        <p className="mb-4 text-sm text-slate-600">
          Connect Freighter on {NETWORK.name}. You&apos;ll sign one message to unlock your encryption key: it is derived from your wallet, so it
          works on any device and nothing needs backing up.
        </p>
        <Btn
          onClick={async () => {
            setErr(null);
            await connectWallet().catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
          }}
        >
          Connect Freighter
        </Btn>
        {err && <p className="mt-3 text-sm text-rose-700">{err}</p>}
      </Card>
      <Card title="Try a demo persona">
        {IS_TESTNET && DEMO_PERSONAS.length ? (
          <>
            <p className="mb-3 text-sm text-slate-600">No wallet needed. Throwaway testnet accounts, shared by every visitor: don&apos;t enter real data.</p>
            <div className="space-y-2">
              {DEMO_PERSONAS.map((p) => (
                <button
                  key={p.address}
                  onClick={() => startDemo(p.address)}
                  className="w-full rounded-xl border border-slate-200 p-3 text-left hover:border-teal-600 hover:bg-teal-50"
                >
                  <p className="text-sm font-medium text-slate-900">{p.label}</p>
                  <p className="text-xs text-slate-500">{p.blurb}</p>
                </button>
              ))}
            </div>
          </>
        ) : (
          <p className="text-sm text-slate-500">
            Demo personas aren&apos;t configured on this deployment. Run <code className="rounded bg-slate-100 px-1">npm run setup:demo</code> to
            create them locally.
          </p>
        )}
      </Card>
    </div>
  );
}

function Dashboard() {
  const { account, care } = useSession();
  const me = account!;
  const profile = useLoad(() => read(care.get_provider({ account: me })), [care, me]);
  const providers = useLoad(() => read(care.list_providers({ role: null, verified_only: true, offset: 0, limit: 50 })), [care]);
  const [register, setRegister] = useState(false);
  const [asPatient, setAsPatient] = useState(false);

  const list: Provider[] = providers.data ?? [];
  const mine = profile.data ?? null;
  const view = mine && !asPatient ? mine.role : "patient";

  return (
    <div className="space-y-5">
      <Funding />
      <KeyBanner />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">
            {view === "patient" ? "Patient dashboard" : `${mine!.name} · ${roleName[mine!.role]}`}
          </h1>
          {mine && !mine.verified && (
            <p className="text-sm text-amber-700">Your provider profile is awaiting verification by the admin. Patients can&apos;t book you yet.</p>
          )}
        </div>
        <div className="flex gap-2">
          {mine && (
            <Btn variant="ghost" onClick={() => setAsPatient(!asPatient)}>
              {asPatient ? "Provider view" : "Patient view"}
            </Btn>
          )}
          <Btn variant="ghost" onClick={() => setRegister(true)}>
            {mine ? "Edit provider profile" : "I'm a healthcare provider"}
          </Btn>
        </div>
      </div>
      {(profile.error || providers.error) && <p className="text-sm text-rose-700">{profile.error || providers.error}</p>}

      {view === "patient" && <PatientDashboard providers={list} />}
      {(view === Role.Physician || view === Role.Specialist) && <ClinicianDashboard me={mine!} providers={list} />}
      {view === Role.Laboratory && <LabDashboard me={mine!} providers={list} />}
      {view === Role.Pharmacy && <PharmacyDashboard me={mine!} providers={list} />}

      <Activity />

      <Modal open={register} onClose={() => setRegister(false)} title="Provider profile">
        <RegisterProvider
          existing={mine}
          onDone={() => {
            setRegister(false);
            void profile.reload();
            void providers.reload();
          }}
        />
      </Modal>
    </div>
  );
}

/** Testnet accounts must exist (be funded) before they can transact. */
function Funding() {
  const { account, mode } = useSession();
  const [state, setState] = useState<"checking" | "ok" | "missing">("checking");
  useEffect(() => {
    if (mode !== "wallet") return;
    new rpc.Server(NETWORK.rpcUrl)
      .getAccount(account!)
      .then(() => setState("ok"))
      .catch(() => setState("missing"));
  }, [account, mode]);
  if (mode !== "wallet" || state !== "missing") return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
      <p>This account doesn&apos;t exist on {NETWORK.name} yet. Fund it with test XLM to start.</p>
      {IS_TESTNET && (
        <Btn
          onClick={async () => {
            const r = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(account!)}`);
            if (!r.ok) throw new Error("Friendbot failed, try again in a minute.");
            setState("ok");
          }}
        >
          Fund with Friendbot
        </Btn>
      )}
    </div>
  );
}

/**
 * Others encrypt records to the public key this account publishes on-chain.
 * Wallet users unlock their key with one signature; then publish it once.
 */
function KeyBanner() {
  const { account, keypair, care, run, unlockKey } = useSession();
  const onChain = useLoad(() => read(care.get_encryption_key({ account: account! })), [care, account]);
  if (!keypair) {
    return (
      <Banner text="Unlock your encryption key to read and write records. Freighter will ask you to sign a message (no fee).">
        <Btn onClick={unlockKey}>Unlock</Btn>
      </Banner>
    );
  }
  if (!onChain.loaded || onChain.error) return null;
  if (onChain.data && bytesEqual(onChain.data, keypair.publicKey)) return null;
  return (
    <Banner
      text={
        onChain.data
          ? "This browser's encryption key differs from the one on-chain. Republish it so new records are encrypted to this key (old ones stay readable only with the old key)."
          : "Activate secure records: publish your encryption public key so doctors and labs can encrypt records for you."
      }
    >
      <Btn
        onClick={async () => {
          await run("Activated secure records", (c) => c.set_encryption_key({ account: account!, public_key: keypair.publicKey }));
          await onChain.reload();
        }}
      >
        {onChain.data ? "Republish key" : "Activate"}
      </Btn>
    </Banner>
  );
}

function Banner({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-teal-50 p-4 text-sm text-teal-900 ring-1 ring-teal-200">
      <p className="max-w-2xl">{text}</p>
      {children}
    </div>
  );
}

function Activity() {
  const { activity } = useSession();
  if (!activity.length) return null;
  return (
    <Card title="Activity (this session)">
      <ul className="space-y-1 text-sm">
        {activity.map((a, i) => (
          <li key={i} className="flex items-center justify-between gap-3">
            <span className={a.error ? "text-rose-700" : "text-slate-700"}>
              {a.error ? "✕" : "✓"} {a.label}
              {a.error && <span className="text-xs"> · {a.error}</span>}
            </span>
            <TxLink hash={a.hash} />
          </li>
        ))}
      </ul>
    </Card>
  );
}
