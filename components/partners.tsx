"use client";
import { useState } from "react";

import {
  formatAmount,
  LabStatus,
  parseAmount,
  prepareRecord,
  read,
  Role,
  RxStatus,
  tokenById,
  type LabOrder,
  type Prescription,
  type Provider,
} from "@docspecialcare/sdk";

import { NETWORK } from "@/lib/config";
import { fileToB64, labStatus, MAX_UPLOAD_BYTES, money, nowSecs, rxStatus, when } from "@/lib/format";

import { useSession } from "./session";
import { PAGE, RecordButton, useLoad, useNames } from "./shared";
import { Acc, Badge, Btn, Card, Empty, Field, Modal, inputCls } from "./ui";

/** Tokens the UI offers. The contract enforces its own allow-list. */
export const TOKENS = [NETWORK.tokens.XLM, ...(NETWORK.tokens.USDC ? [NETWORK.tokens.USDC] : [])];

function TokenSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select className={`${inputCls} w-auto`} value={value} onChange={(e) => onChange(e.target.value)}>
      {TOKENS.map((t) => (
        <option key={t.contractId} value={t.contractId}>
          {t.symbol}
        </option>
      ))}
    </select>
  );
}

export function LabDashboard({ me, providers }: { me: Provider; providers: Provider[] }) {
  const { care } = useSession();
  const { name } = useNames(providers);
  const orders = useLoad(() => read(care.lab_orders_for({ account: me.account, offset: 0, limit: PAGE })), [care, me.account]);
  const [upload, setUpload] = useState<LabOrder | null>(null);
  const groups: [string, LabStatus][] = [
    ["Ready to test (paid)", LabStatus.Paid],
    ["Awaiting patient payment", LabStatus.AwaitingPayment],
    ["Results delivered", LabStatus.ResultReady],
  ];
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      {groups.map(([title, st]) => {
        const list = orders.data?.filter((o) => o.status === st) ?? [];
        return (
          <Card
            key={st}
            title={`${title} (${list.length})`}
            action={st === LabStatus.Paid ? <Btn variant="ghost" onClick={orders.reload}>Refresh</Btn> : undefined}
          >
            {!list.length && <Empty>Nothing here.</Empty>}
            <div className="space-y-2">
              {list.map((o) => (
                <div key={String(o.id)} className="rounded-xl border border-slate-200 p-3">
                  <p className="text-sm font-medium">
                    Order #{String(o.id)} · {money(o.fee, o.token)}
                  </p>
                  <p className="text-xs text-slate-500">
                    <Acc id={o.patient} /> · by {name(o.ordered_by)} · {when(o.created_at)}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <RecordButton id={o.order_record_id} label="Tests" />
                    {st === LabStatus.Paid && <Btn onClick={() => setUpload(o)}>Upload result</Btn>}
                    {o.result_record_id && <RecordButton id={o.result_record_id} label="Result" />}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        );
      })}
      {upload && <UploadResult o={upload} me={me} onClose={() => setUpload(null)} onDone={orders.reload} />}
    </div>
  );
}

function UploadResult({ o, me, onClose, onDone }: { o: LabOrder; me: Provider; onClose: () => void; onDone: () => Promise<void> }) {
  const { reader, store, run } = useSession();
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  return (
    <Modal open onClose={onClose} title={`Result for order #${o.id}`}>
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          Encrypted for the patient and the ordering doctor. Submitting releases {money(o.fee, o.token)} to you.
        </p>
        <Field label="Summary / values">
          <textarea className={inputCls} rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Haemoglobin 13.2 g/dL (ref 12–16)…" />
        </Field>
        <Field label="Report file (PDF/image, max 3 MB)">
          <input type="file" className="text-sm" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </Field>
        <Btn
          disabled={!text && !file}
          onClick={async () => {
            if (file && file.size > MAX_UPLOAD_BYTES) throw new Error("File is larger than 3 MB.");
            const attachment = file ? { name: file.name, mime: file.type || "application/octet-stream", dataB64: await fileToB64(file) } : undefined;
            const { id, hash } = await prepareRecord({
              reader,
              store,
              prefix: "res",
              body: { title: `Lab result · ${me.name}`, text, attachment },
              readers: [o.patient, o.ordered_by, me.account],
            });
            await run(`Submitted result for order #${o.id}`, (c) =>
              c.submit_lab_result({ lab: me.account, lab_order_id: o.id, result_record_id: id, result_hash: hash }),
            );
            await onDone();
            onClose();
          }}
        >
          Encrypt & submit
        </Btn>
      </div>
    </Modal>
  );
}

export function PharmacyDashboard({ me, providers }: { me: Provider; providers: Provider[] }) {
  const { care, run } = useSession();
  const { name } = useNames(providers);
  const rxs = useLoad(() => read(care.prescriptions_for({ account: me.account, offset: 0, limit: PAGE })), [care, me.account]);
  const mine = rxs.data?.filter((r) => r.pharmacy === me.account) ?? [];
  const [price, setPrice] = useState<Record<string, string>>({});
  const [token, setToken] = useState<Record<string, string>>({});
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title={`Prescriptions sent to you (${mine.length})`} action={<Btn variant="ghost" onClick={rxs.reload}>Refresh</Btn>}>
        {!mine.length && <Empty>Patients send prescriptions here from their app.</Empty>}
        <div className="space-y-2">
          {mine.map((rx) => {
            const k = String(rx.id);
            const tok = token[k] ?? rx.token ?? TOKENS[0]!.contractId;
            const decimals = tokenById(NETWORK, tok)?.decimals ?? 7;
            return (
              <div key={k} className="rounded-xl border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium">
                    Rx #{k} · {name(rx.prescriber)}
                  </p>
                  <Badge status={rxStatus[rx.status]} />
                </div>
                <p className="text-xs text-slate-500">
                  <Acc id={rx.patient} /> · expires {when(rx.expires_at)}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <RecordButton id={rx.record_id} />
                  {(rx.status === RxStatus.Issued || rx.status === RxStatus.Quoted) && (
                    <>
                      <input
                        className={`${inputCls} w-24`}
                        placeholder="Price"
                        inputMode="decimal"
                        value={price[k] ?? ""}
                        onChange={(e) => setPrice({ ...price, [k]: e.target.value })}
                      />
                      <TokenSelect value={tok} onChange={(v) => setToken({ ...token, [k]: v })} />
                      <Btn
                        disabled={!price[k]}
                        onClick={async () => {
                          const amount = parseAmount(price[k]!, decimals);
                          await run(`Quoted Rx #${k}`, (c) =>
                            c.quote_prescription({ pharmacy: me.account, prescription_id: rx.id, token: tok, price: amount }),
                          );
                          await rxs.reload();
                        }}
                      >
                        {rx.status === RxStatus.Quoted ? "Update quote" : "Send quote"}
                      </Btn>
                    </>
                  )}
                  {rx.status === RxStatus.Quoted && <span className="text-xs text-slate-500">Quoted {money(rx.price, rx.token)}, waiting for patient.</span>}
                  {rx.status === RxStatus.Paid && (
                    <Btn
                      onClick={async () => {
                        await run(`Dispensed Rx #${k}`, (c) => c.dispense_prescription({ pharmacy: me.account, prescription_id: rx.id }));
                        await rxs.reload();
                      }}
                    >
                      Dispense & receive {money(rx.price, rx.token)}
                    </Btn>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
      <VerifyRx />
    </div>
  );
}

/** Anyone can check a prescription is genuine and not already dispensed. */
function VerifyRx() {
  const { care } = useSession();
  const [id, setId] = useState("");
  const [rx, setRx] = useState<Prescription | null | undefined>(undefined);
  const expired = rx ? nowSecs() > rx.expires_at : false;
  return (
    <Card title="Verify a prescription">
      <p className="mb-3 text-sm text-slate-600">
        Check any prescription against the contract: who issued it, whether it expired, and whether it was already dispensed.
      </p>
      <div className="flex gap-2">
        <input className={inputCls} placeholder="Prescription #" value={id} onChange={(e) => setId(e.target.value.replace(/\D/g, ""))} />
        <Btn disabled={!id} onClick={async () => setRx(await read(care.get_prescription({ id: BigInt(id) })))}>
          Check
        </Btn>
      </div>
      {rx === null && <p className="mt-3 text-sm text-rose-700">No such prescription on-chain. Possible forgery.</p>}
      {rx && (
        <dl className="mt-3 grid grid-cols-2 gap-1 text-sm">
          <dt className="text-slate-500">Status</dt>
          <dd>
            <Badge status={rxStatus[rx.status]} />
          </dd>
          <dt className="text-slate-500">Prescriber</dt>
          <dd>
            <Acc id={rx.prescriber} />
          </dd>
          <dt className="text-slate-500">Issued</dt>
          <dd>{when(rx.issued_at)}</dd>
          <dt className="text-slate-500">Expires</dt>
          <dd className={expired ? "text-rose-700" : ""}>{when(rx.expires_at)}</dd>
          <dt className="text-slate-500">Dispensed</dt>
          <dd>{rx.dispensed_at != null ? when(rx.dispensed_at) : "No"}</dd>
        </dl>
      )}
    </Card>
  );
}

const ROLE_OPTIONS: [Role, string][] = [
  [Role.Physician, "General physician"],
  [Role.Specialist, "Specialist / consultant"],
  [Role.Laboratory, "Laboratory"],
  [Role.Pharmacy, "Pharmacy"],
];

export function RegisterProvider({ existing, onDone }: { existing?: Provider | null; onDone: () => void }) {
  const { account, run } = useSession();
  const [role, setRole] = useState<Role>(existing?.role ?? Role.Physician);
  const [name, setName] = useState(existing?.name ?? "");
  const [specialty, setSpecialty] = useState(existing?.specialty ?? "");
  const [license, setLicense] = useState(existing?.license_id ?? "");
  const [feeToken, setFeeToken] = useState(existing?.fee_token ?? TOKENS[0]!.contractId);
  const decimals = tokenById(NETWORK, feeToken)?.decimals ?? 7;
  const [fee, setFee] = useState(existing ? formatAmount(existing.fee, decimals) : "5");
  return (
    <div className="space-y-3">
      <Field label="I am a">
        <select className={inputCls} value={role} onChange={(e) => setRole(Number(e.target.value) as Role)}>
          {ROLE_OPTIONS.map(([r, l]) => (
            <option key={r} value={r}>
              {l}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Display name">
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Dr. Ada Okafor / CityLab Diagnostics" />
      </Field>
      <Field label={role === Role.Specialist ? "Specialty" : role === Role.Laboratory ? "Services" : "Description"}>
        <input
          className={inputCls}
          value={specialty}
          onChange={(e) => setSpecialty(e.target.value)}
          placeholder={role === Role.Specialist ? "Cardiology" : "General practice"}
        />
      </Field>
      <Field label="License / registration number">
        <input className={inputCls} value={license} onChange={(e) => setLicense(e.target.value)} />
      </Field>
      {role !== Role.Pharmacy && (
        <Field label={role === Role.Laboratory ? "Test fee" : "Consultation fee"}>
          <div className="flex gap-2">
            <input className={inputCls} inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} />
            <TokenSelect value={feeToken} onChange={setFeeToken} />
          </div>
        </Field>
      )}
      <Btn
        disabled={!name || !license}
        onClick={async () => {
          const amount = role === Role.Pharmacy ? 0n : parseAmount(fee || "0", decimals);
          await run("Saved provider profile", (c) =>
            c.register_provider({ provider: account!, role, name, specialty, license_id: license, fee_token: feeToken, fee: amount }),
          );
          onDone();
        }}
      >
        Save profile
      </Btn>
      <p className="text-xs text-slate-500">
        Providers must be verified (a license check by the DocSpecialCare admin) before patients can book them. The public testnet demo
        verifies automatically.
      </p>
    </div>
  );
}
