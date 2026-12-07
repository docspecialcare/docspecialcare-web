"use client";
import { useState } from "react";

import {
  ConsultStatus,
  prepareRecord,
  read,
  RecordKind,
  Role,
  type Consultation,
  type Provider,
} from "@docspecialcare/sdk";

import { consultStatus, labStatus, money, rxStatus, when } from "@/lib/format";

import { useSession } from "./session";
import { ConsultRoom, PAGE, RecordButton, useLoad, useNames } from "./shared";
import { Acc, Badge, Btn, Card, Empty, Field, Modal, inputCls } from "./ui";

type Med = { name: string; dose: string; frequency: string; days: string };
const emptyMed: Med = { name: "", dose: "", frequency: "", days: "" };

/** Dashboard for physicians and specialists. */
export function ClinicianDashboard({ me, providers }: { me: Provider; providers: Provider[] }) {
  const { care } = useSession();
  const { name } = useNames(providers);
  const acct = me.account;
  const consults = useLoad(() => read(care.consultations_for({ account: acct, offset: 0, limit: PAGE })), [care, acct]);
  const labs = useLoad(() => read(care.lab_orders_for({ account: acct, offset: 0, limit: PAGE })), [care, acct]);
  const refs = useLoad(() => read(care.referrals_for({ account: acct, offset: 0, limit: PAGE })), [care, acct]);
  const rxs = useLoad(() => read(care.prescriptions_for({ account: acct, offset: 0, limit: PAGE })), [care, acct]);
  const reloadAll = async () => {
    await Promise.all([consults.reload(), labs.reload(), refs.reload(), rxs.reload()]);
  };
  const [room, setRoom] = useState<Consultation | null>(null);
  const [act, setAct] = useState<Consultation | null>(null);

  const upcoming = consults.data?.filter((c) => c.status === ConsultStatus.Booked) ?? [];
  const past = consults.data?.filter((c) => c.status !== ConsultStatus.Booked) ?? [];
  const completed = past.filter((c) => c.status === ConsultStatus.Completed);
  const earned = new Map<string, bigint>();
  for (const c of completed) earned.set(c.token, (earned.get(c.token) ?? 0n) + c.fee);

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title={`Upcoming patients (${upcoming.length})`} action={<Btn variant="ghost" onClick={reloadAll}>Refresh</Btn>}>
        {!upcoming.length && <Empty>No booked consultations. Patients book your free slots and pay into escrow.</Empty>}
        <div className="space-y-2">
          {upcoming.map((c) => (
            <div key={String(c.id)} className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">
                    #{String(c.id)} · <Acc id={c.patient} />
                  </p>
                  <p className="text-xs text-slate-500">
                    {when(c.slot_start)} · {money(c.fee, c.token)} in escrow
                    {c.referral_id != null ? ` · referral #${c.referral_id}` : ""}
                  </p>
                </div>
                <Badge status={consultStatus[c.status]} />
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <Btn onClick={() => setRoom(c)}>Open consultation</Btn>
                <Btn variant="ghost" onClick={() => setAct(c)}>
                  Clinical actions
                </Btn>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Lab orders you placed">
        {!labs.data?.length && <Empty>No lab orders yet.</Empty>}
        <div className="space-y-2">
          {labs.data?.map((o) => (
            <div key={String(o.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3">
              <p className="text-sm">
                #{String(o.id)} · {name(o.lab)} · <Acc id={o.patient} />
              </p>
              <div className="flex items-center gap-2">
                <Badge status={labStatus[o.status]} />
                {o.result_record_id && <RecordButton id={o.result_record_id} label="Result" />}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Referrals">
        {!refs.data?.length && <Empty>No referrals yet.</Empty>}
        <div className="space-y-2">
          {refs.data?.map((r) => (
            <div key={String(r.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3">
              <p className="text-sm">
                {r.from_provider === acct ? (
                  <>
                    To <b>{name(r.to_specialist)}</b>
                  </>
                ) : (
                  <>
                    From <b>{name(r.from_provider)}</b>
                  </>
                )}{" "}
                · <Acc id={r.patient} />
              </p>
              <div className="flex items-center gap-2">
                <Badge status={r.used_by_consultation != null ? "Used" : "Issued"} />
                <RecordButton id={r.letter_record_id} label="Letter" />
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Prescriptions issued">
        {!rxs.data?.length && <Empty>No prescriptions yet.</Empty>}
        <div className="space-y-2">
          {rxs.data?.map((rx) => (
            <div key={String(rx.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3">
              <p className="text-sm">
                Rx #{String(rx.id)} · <Acc id={rx.patient} />
              </p>
              <div className="flex items-center gap-2">
                <Badge status={rxStatus[rx.status]} />
                <RecordButton id={rx.record_id} />
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Completed">
        <p className="mb-3 text-sm text-slate-600">
          Earned via escrow:{" "}
          <b>{earned.size ? [...earned].map(([t, v]) => money(v, t)).join(" + ") : money(0n, me.fee_token)}</b> across {completed.length}{" "}
          consultations.
        </p>
        <div className="space-y-1">
          {past.map((c) => (
            <div key={String(c.id)} className="flex items-center justify-between text-sm">
              <span>
                #{String(c.id)} · <Acc id={c.patient} /> · {when(c.slot_start)}
              </span>
              <span className="flex items-center gap-2">
                {c.status === ConsultStatus.Completed && (
                  <button className="whitespace-nowrap text-xs text-teal-700 hover:underline" onClick={() => setAct(c)}>
                    Follow-up
                  </button>
                )}
                <Badge status={consultStatus[c.status]} />
              </span>
            </div>
          ))}
        </div>
      </Card>

      {room && <ConsultRoom c={room} otherName="your patient" onClose={() => setRoom(null)} />}
      {act && <ActionsModal c={act} me={me} providers={providers} onClose={() => setAct(null)} onDone={reloadAll} />}
    </div>
  );
}

function ActionsModal({
  c,
  me,
  providers,
  onClose,
  onDone,
}: {
  c: Consultation;
  me: Provider;
  providers: Provider[];
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const { reader, store, run } = useSession();
  const acct = me.account;
  const [tab, setTab] = useState<"note" | "refer" | "lab" | "rx" | "close">("note");
  const specialists = providers.filter((p) => p.role === Role.Specialist && p.account !== acct);
  const labs = providers.filter((p) => p.role === Role.Laboratory);
  const [text, setText] = useState("");
  const [target, setTarget] = useState("");
  const [tests, setTests] = useState("Full blood count\nLipid profile");
  const [meds, setMeds] = useState<Med[]>([{ ...emptyMed }]);
  const [days, setDays] = useState(30);
  const seal = (prefix: string, body: unknown, readers: string[]) => prepareRecord({ reader, store, prefix, body, readers });
  const done = async () => {
    await onDone();
    onClose();
  };

  const tabs = [
    ["note", "Note"],
    ["refer", "Refer"],
    ["lab", "Order test"],
    ["rx", "Prescribe"],
    ["close", "Complete"],
  ] as const;

  return (
    <Modal open onClose={onClose} title={`Consultation #${c.id}`}>
      <div className="mb-4 flex gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1">
        {tabs.map(([k, l]) => (
          <button
            key={k}
            onClick={() => {
              setTab(k);
              setTarget("");
            }}
            className={`shrink-0 rounded-md px-3 py-1 text-sm ${tab === k ? "bg-white font-medium shadow-sm" : "text-slate-600"}`}
          >
            {l}
          </button>
        ))}
      </div>

      {tab === "note" && (
        <div className="space-y-3">
          <Field label="Consultation note (encrypted, visible to you and the patient)">
            <textarea className={inputCls} rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="Presenting complaint, findings, plan…" />
          </Field>
          <Btn
            disabled={!text}
            onClick={async () => {
              const { id, hash } = await seal("note", { title: `Consultation note · ${me.name}`, text }, [c.patient, acct]);
              await run(`Saved note for #${c.id}`, (care) =>
                care.add_record({
                  caller: acct,
                  record_id: id,
                  patient: c.patient,
                  kind: RecordKind.ConsultNote,
                  content_hash: hash,
                  consultation_id: c.id,
                }),
              );
              setText("");
              await done();
            }}
          >
            Encrypt & save note
          </Btn>
        </div>
      )}

      {tab === "refer" && (
        <div className="space-y-3">
          <Field label="Specialist">
            <select className={inputCls} value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Choose a verified specialist…</option>
              {specialists.map((s) => (
                <option key={s.account} value={s.account}>
                  {s.name} · {s.specialty} · {money(s.fee, s.fee_token)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Referral letter (encrypted for patient + specialist)">
            <textarea className={inputCls} rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Reason for referral, history, current medication…" />
          </Field>
          <Btn
            disabled={!target || !text}
            onClick={async () => {
              const { id, hash } = await seal("ref", { title: `Referral from ${me.name}`, text }, [c.patient, acct, target]);
              await run(`Referred #${c.id} to a specialist`, (care) =>
                care.refer_to_specialist({ provider: acct, consultation_id: c.id, specialist: target, letter_record_id: id, letter_hash: hash }),
              );
              await done();
            }}
          >
            Send referral
          </Btn>
        </div>
      )}

      {tab === "lab" && (
        <div className="space-y-3">
          <Field label="Laboratory">
            <select className={inputCls} value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Choose a verified lab…</option>
              {labs.map((s) => (
                <option key={s.account} value={s.account}>
                  {s.name} · {money(s.fee, s.fee_token)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Tests (one per line, encrypted for patient + lab)">
            <textarea className={inputCls} rows={4} value={tests} onChange={(e) => setTests(e.target.value)} />
          </Field>
          <Btn
            disabled={!target || !tests.trim()}
            onClick={async () => {
              const list = tests
                .split("\n")
                .map((t) => t.trim())
                .filter(Boolean);
              const { id, hash } = await seal("lab", { title: `Lab request from ${me.name}`, tests: list, text }, [c.patient, acct, target]);
              await run(`Ordered tests for #${c.id}`, (care) =>
                care.order_lab_test({ provider: acct, consultation_id: c.id, lab: target, order_record_id: id, order_hash: hash }),
              );
              await done();
            }}
          >
            Order test
          </Btn>
        </div>
      )}

      {tab === "rx" && (
        <div className="space-y-3">
          {meds.map((m, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2">
              {(["name", "dose", "frequency", "days"] as const).map((k) => (
                <input
                  key={k}
                  className={inputCls}
                  placeholder={{ name: "Medication", dose: "Dose e.g. 500mg", frequency: "e.g. twice daily", days: "Days" }[k]}
                  value={m[k]}
                  onChange={(e) => setMeds(meds.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))}
                />
              ))}
            </div>
          ))}
          <button className="text-sm text-teal-700 hover:underline" onClick={() => setMeds([...meds, { ...emptyMed }])}>
            + Add medication
          </button>
          <Field label="Instructions">
            <textarea className={inputCls} rows={2} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          <Field label="Valid for (days, 1–365)">
            <input type="number" min={1} max={365} className={inputCls} value={days} onChange={(e) => setDays(Number(e.target.value))} />
          </Field>
          <Btn
            disabled={!meds.some((m) => m.name) || days < 1 || days > 365}
            onClick={async () => {
              const body = { title: `Prescription · ${me.name}`, medications: meds.filter((m) => m.name), text };
              const { id, hash } = await seal("rx", body, [c.patient, acct]);
              await run(`Prescribed for #${c.id}`, (care) =>
                care.issue_prescription({ prescriber: acct, consultation_id: c.id, record_id: id, details_hash: hash, valid_days: days }),
              );
              await done();
            }}
          >
            Sign & issue prescription
          </Btn>
        </div>
      )}

      {tab === "close" && c.status !== ConsultStatus.Booked && (
        <p className="text-sm text-slate-600">This consultation is already {consultStatus[c.status].toLowerCase()}.</p>
      )}
      {tab === "close" && c.status === ConsultStatus.Booked && (
        <div className="space-y-3 text-sm text-slate-600">
          <p>
            Completing releases <b>{money(c.fee, c.token)}</b> from escrow to you. Referrals, test orders and prescriptions can still be issued
            afterwards.
          </p>
          <div className="flex gap-2">
            <Btn
              onClick={async () => {
                await run(`Completed #${c.id}`, (care) => care.complete_consultation({ provider: acct, consultation_id: c.id }));
                await done();
              }}
            >
              Complete & get paid
            </Btn>
            <Btn
              variant="danger"
              onClick={async () => {
                if (!confirm("Cancel and refund the patient?")) return;
                await run(`Cancelled #${c.id}`, (care) => care.cancel_consultation({ caller: acct, consultation_id: c.id }));
                await done();
              }}
            >
              Cancel & refund patient
            </Btn>
          </div>
        </div>
      )}
    </Modal>
  );
}
