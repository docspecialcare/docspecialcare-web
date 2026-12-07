"use client";
import { useEffect, useState } from "react";

import {
  ConsultStatus,
  LabStatus,
  prepareRecord,
  read,
  RecordKind,
  Role,
  RxStatus,
  syncShares,
  type ChainRecord,
  type Consultation,
  type LabOrder,
  type Prescription,
  type Provider,
} from "@docspecialcare/sdk";

import {
  consultStatus,
  fileToB64,
  labStatus,
  MAX_UPLOAD_BYTES,
  money,
  nowSecs,
  recordKind,
  roleName,
  rxStatus,
  when,
} from "@/lib/format";

import { BookModal } from "./booking";
import { useSession } from "./session";
import { ConsultRoom, PAGE, RecordButton, useLoad, useNames } from "./shared";
import { Badge, Btn, Card, Empty, Field, Modal, inputCls } from "./ui";

const NO_SHOW_GRACE = 86_400n;
type Names = ReturnType<typeof useNames>;

export function PatientDashboard({ providers }: { providers: Provider[] }) {
  const { account, keypair, care, reader, store } = useSession();
  const names = useNames(providers);
  const { byId, name } = names;
  const me = account!;

  const consults = useLoad(() => read(care.consultations_for({ account: me, offset: 0, limit: PAGE })), [care, me]);
  const referrals = useLoad(() => read(care.referrals_for({ account: me, offset: 0, limit: PAGE })), [care, me]);
  const labs = useLoad(() => read(care.lab_orders_for({ account: me, offset: 0, limit: PAGE })), [care, me]);
  const rxs = useLoad(() => read(care.prescriptions_for({ account: me, offset: 0, limit: PAGE })), [care, me]);
  const records = useLoad(() => read(care.records_for({ account: me, offset: 0, limit: PAGE })), [care, me]);
  const reloadAll = async () => {
    await Promise.all([consults.reload(), referrals.reload(), labs.reload(), rxs.reload(), records.reload()]);
  };

  // Hand record keys to anyone the patient has granted on-chain (e.g. a pharmacy after assign_pharmacy).
  const sync = async () => {
    if (keypair) await syncShares({ reader, store, account: me, keypair }).catch(() => 0);
  };
  const recordCount = records.data?.length;
  useEffect(() => {
    void sync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, keypair, recordCount]);

  const [booking, setBooking] = useState<{ p: Provider; referral?: bigint } | null>(null);
  const [room, setRoom] = useState<Consultation | null>(null);
  const physicians = providers.filter((p) => p.role === Role.Physician);
  const pharmacies = providers.filter((p) => p.role === Role.Pharmacy);

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title="1 · See a doctor online">
        <p className="mb-3 text-sm text-slate-600">Pick a general physician and a time slot. No queue: you join the video call at your slot.</p>
        <div className="space-y-2">
          {physicians.length === 0 && <Empty>No verified physicians yet.</Empty>}
          {physicians.map((p) => (
            <div key={p.account} className="flex items-center justify-between rounded-xl border border-slate-200 p-3">
              <div>
                <p className="font-medium text-slate-900">{p.name}</p>
                <p className="text-xs text-slate-500">
                  {p.specialty} · {money(p.fee, p.fee_token)}
                </p>
              </div>
              <Btn onClick={() => setBooking({ p })}>Book</Btn>
            </div>
          ))}
        </div>
      </Card>

      <Card title="2 · Specialist referrals">
        {!referrals.data?.length && <Empty>When a doctor refers you to a specialist, the referral appears here.</Empty>}
        <div className="space-y-2">
          {referrals.data?.map((r) => {
            const spec = byId[r.to_specialist];
            return (
              <div key={String(r.id)} className="rounded-xl border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm">
                    <b>{name(r.from_provider)}</b> → <b>{name(r.to_specialist)}</b>
                    {spec && <span className="text-slate-500"> ({spec.specialty})</span>}
                  </p>
                  <Badge status={r.used_by_consultation != null ? "Used" : "Issued"} />
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <RecordButton id={r.letter_record_id} label="Referral letter" />
                  {r.used_by_consultation == null && spec && (
                    <Btn onClick={() => setBooking({ p: spec, referral: r.id })}>Book specialist ({money(spec.fee, spec.fee_token)})</Btn>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <Card title="My consultations" action={<Btn variant="ghost" onClick={reloadAll}>Refresh</Btn>}>
        {!consults.data?.length && <Empty>No consultations yet.</Empty>}
        <div className="space-y-2">
          {consults.data?.map((c) => (
            <div key={String(c.id)} className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    #{String(c.id)} · {name(c.provider)} <span className="font-normal text-slate-500">({roleName[c.provider_role]})</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {when(c.slot_start)} · {money(c.fee, c.token)}{" "}
                    {c.status === ConsultStatus.Booked ? "in escrow" : c.status === ConsultStatus.Completed ? "paid" : "refunded"}
                  </p>
                </div>
                <Badge status={consultStatus[c.status]} />
              </div>
              {c.status === ConsultStatus.Booked && (
                <div className="mt-2 flex gap-2">
                  <Btn onClick={() => setRoom(c)}>Open consultation</Btn>
                  <CancelBtn c={c} onDone={reloadAll} />
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>

      <Card title="3 · Lab tests">
        {!labs.data?.length && <Empty>Tests your doctor orders appear here.</Empty>}
        <div className="space-y-2">
          {labs.data?.map((o) => (
            <LabRow key={String(o.id)} o={o} names={names} providers={providers} onDone={reloadAll} />
          ))}
        </div>
      </Card>

      <Card title="4 · Prescriptions">
        {!rxs.data?.length && <Empty>Prescriptions from your doctor appear here.</Empty>}
        <div className="space-y-2">
          {rxs.data?.map((rx) => (
            <RxRow
              key={String(rx.id)}
              rx={rx}
              names={names}
              pharmacies={pharmacies}
              onDone={async () => {
                await reloadAll();
                await sync();
              }}
            />
          ))}
        </div>
      </Card>

      <Card title="My health records" action={<UploadBtn onDone={reloadAll} />}>
        <p className="mb-3 text-xs text-slate-500">
          Encrypted in your browser. Stellar stores only a fingerprint (sha-256) and who may open each record. You decide who sees what.
        </p>
        {!records.data?.length && <Empty>No records yet.</Empty>}
        <div className="space-y-2">
          {records.data
            ?.filter((r) => r.patient === me)
            .map((r) => (
              <RecordRow
                key={r.id}
                r={r}
                names={names}
                providers={providers}
                onDone={async () => {
                  await records.reload();
                  await sync();
                }}
              />
            ))}
        </div>
      </Card>

      {booking && <BookModal provider={booking.p} referralId={booking.referral} onClose={() => setBooking(null)} onBooked={reloadAll} />}
      {room && <ConsultRoom c={room} otherName={name(room.provider)} onClose={() => setRoom(null)} />}
    </div>
  );
}

function CancelBtn({ c, onDone }: { c: Consultation; onDone: () => Promise<void> }) {
  const { account, run } = useSession();
  const now = nowSecs();
  if (now >= c.slot_start && now < c.slot_start + NO_SHOW_GRACE) return null;
  return (
    <Btn
      variant="danger"
      onClick={async () => {
        if (!confirm("Cancel and get your fee refunded?")) return;
        await run(`Cancelled consultation #${c.id}`, (care) => care.cancel_consultation({ caller: account!, consultation_id: c.id }));
        await onDone();
      }}
    >
      {now < c.slot_start ? "Cancel & refund" : "Doctor no-show: refund"}
    </Btn>
  );
}

function LabRow({ o, names, providers, onDone }: { o: LabOrder; names: Names; providers: Provider[]; onDone: () => Promise<void> }) {
  const { account, run } = useSession();
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="flex items-center justify-between">
        <p className="text-sm">
          <b>{names.name(o.lab)}</b> <span className="text-slate-500">ordered by {names.name(o.ordered_by)}</span>
        </p>
        <Badge status={labStatus[o.status]} />
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <RecordButton id={o.order_record_id} label="Tests" />
        {o.status === LabStatus.AwaitingPayment && (
          <Btn
            onClick={async () => {
              await run(`Paid lab order #${o.id}`, (c) => c.pay_lab_order({ patient: account!, lab_order_id: o.id }));
              await onDone();
            }}
          >
            Pay {money(o.fee, o.token)}
          </Btn>
        )}
        {o.result_record_id && (
          <>
            <RecordButton id={o.result_record_id} label="Result" />
            <ShareBtn recordId={o.result_record_id} providers={providers} onDone={onDone} />
          </>
        )}
      </div>
      {o.status === LabStatus.Paid && (
        <p className="mt-2 text-xs text-slate-500">Paid into escrow. Visit the lab; the lab is paid when it uploads your result.</p>
      )}
    </div>
  );
}

function RxRow({ rx, names, pharmacies, onDone }: { rx: Prescription; names: Names; pharmacies: Provider[]; onDone: () => Promise<void> }) {
  const { account, run } = useSession();
  const [ph, setPh] = useState("");
  const expired = nowSecs() > rx.expires_at;
  const open = (rx.status === RxStatus.Issued || rx.status === RxStatus.Quoted) && !expired;
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="flex items-center justify-between">
        <p className="text-sm">
          Rx #{String(rx.id)} from <b>{names.name(rx.prescriber)}</b>
          <span className="block text-xs text-slate-500">
            valid until {when(rx.expires_at)}
            {rx.pharmacy && ` · pharmacy: ${names.name(rx.pharmacy)}`}
          </span>
        </p>
        <Badge status={expired && rx.status !== RxStatus.Dispensed ? "Expired" : rxStatus[rx.status]} />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <RecordButton id={rx.record_id} label="Prescription" />
        {open && (
          <>
            <select className={`${inputCls} w-auto`} value={ph} onChange={(e) => setPh(e.target.value)}>
              <option value="">{rx.pharmacy ? "Change pharmacy…" : "Choose pharmacy…"}</option>
              {pharmacies.map((p) => (
                <option key={p.account} value={p.account}>
                  {p.name}
                </option>
              ))}
            </select>
            <Btn
              disabled={!ph}
              onClick={async () => {
                await run(`Sent Rx #${rx.id} to ${names.name(ph)}`, (c) =>
                  c.assign_pharmacy({ patient: account!, prescription_id: rx.id, pharmacy: ph }),
                );
                setPh("");
                await onDone();
              }}
            >
              Send to pharmacy
            </Btn>
          </>
        )}
        {rx.status === RxStatus.Quoted && rx.price != null && !expired && (
          <Btn
            onClick={async () => {
              await run(`Paid Rx #${rx.id}`, (c) => c.pay_prescription({ patient: account!, prescription_id: rx.id }));
              await onDone();
            }}
          >
            Pay {money(rx.price, rx.token)}
          </Btn>
        )}
      </div>
      {rx.status === RxStatus.Paid && (
        <p className="mt-2 text-xs text-slate-500">Paid into escrow. Collect your medication; the pharmacy is paid on dispensing.</p>
      )}
    </div>
  );
}

function ShareBtn({ recordId, providers, onDone }: { recordId: string; providers: Provider[]; onDone: () => Promise<void> }) {
  const { account, run } = useSession();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState("");
  return (
    <>
      <Btn variant="ghost" onClick={() => setOpen(true)}>
        Share
      </Btn>
      <Modal open={open} onClose={() => setOpen(false)} title="Share this record">
        <p className="mb-3 text-sm text-slate-600">
          The contract adds them to the record&apos;s access list, then your browser re-encrypts the key for them. Nobody else, including
          the people running this site, can read it.
        </p>
        <Field label="Share with">
          <select className={inputCls} value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">Choose a provider…</option>
            {providers.map((p) => (
              <option key={p.account} value={p.account}>
                {p.name} ({roleName[p.role]})
              </option>
            ))}
          </select>
        </Field>
        <div className="mt-4">
          <Btn
            disabled={!to}
            onClick={async () => {
              await run(`Shared a record`, (c) => c.grant_access({ patient: account!, record_id: recordId, account: to }));
              setOpen(false);
              await onDone();
            }}
          >
            Grant access
          </Btn>
        </div>
      </Modal>
    </>
  );
}

function RecordRow({ r, names, providers, onDone }: { r: ChainRecord; names: Names; providers: Provider[]; onDone: () => Promise<void> }) {
  const { account, run } = useSession();
  const others = r.viewers.filter((v) => v !== account);
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-900">{recordKind[r.kind]}</p>
        <span className="text-xs text-slate-500">{when(r.created_at)}</span>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Can open:{" "}
        {others.length
          ? others.map((o) => (
              <span key={o} className="mr-2 inline-flex items-center gap-1">
                {names.name(o)}
                  <button
                    title="Revoke"
                    className="text-rose-600 hover:underline"
                    onClick={async () => {
                      if (!confirm(`Revoke ${names.name(o)}'s access?`)) return;
                      await run(`Revoked access`, (c) => c.revoke_access({ patient: account!, record_id: r.id, account: o })).catch(
                        (e: unknown) => alert(e instanceof Error ? e.message : String(e)),
                      );
                      await onDone();
                    }}
                  >
                    ×
                  </button>
              </span>
            ))
          : "only you"}
      </p>
      <div className="mt-2 flex gap-2">
        <RecordButton id={r.id} />
        <ShareBtn recordId={r.id} providers={providers} onDone={onDone} />
      </div>
    </div>
  );
}

function UploadBtn({ onDone }: { onDone: () => Promise<void> }) {
  const { account, reader, store, run } = useSession();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  return (
    <>
      <Btn variant="ghost" onClick={() => setOpen(true)}>
        + Upload
      </Btn>
      <Modal open={open} onClose={() => setOpen(false)} title="Upload a health record">
        <div className="space-y-3">
          <Field label="Title">
            <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Previous blood test, allergy list" />
          </Field>
          <Field label="Notes">
            <textarea className={inputCls} rows={3} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          <Field label="File (optional, max 3 MB)">
            <input type="file" className="text-sm" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </Field>
          <Btn
            disabled={!title}
            onClick={async () => {
              if (file && file.size > MAX_UPLOAD_BYTES) throw new Error("File is larger than 3 MB.");
              const attachment = file
                ? { name: file.name, mime: file.type || "application/octet-stream", dataB64: await fileToB64(file) }
                : undefined;
              const { id, hash } = await prepareRecord({ reader, store, prefix: "up", body: { title, text, attachment }, readers: [account!] });
              await run("Uploaded health record", (c) =>
                c.add_record({ caller: account!, record_id: id, patient: account!, kind: RecordKind.PatientUpload, content_hash: hash, consultation_id: null }),
              );
              setOpen(false);
              setTitle("");
              setText("");
              setFile(null);
              await onDone();
            }}
          >
            Encrypt & save
          </Btn>
        </div>
      </Modal>
    </>
  );
}
