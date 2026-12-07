"use client";
import { useEffect, useMemo, useState } from "react";

import { read, type Provider } from "@docspecialcare/sdk";

import { money } from "@/lib/format";

import { useSession } from "./session";
import { Btn, Modal } from "./ui";

const SLOT_MIN = 30;

/** 30-minute slots between 09:00 and 17:00 local time, as unix seconds. */
function daySlots(day: Date): number[] {
  const out: number[] = [];
  for (let h = 9; h < 17; h++)
    for (let m = 0; m < 60; m += SLOT_MIN) {
      const d = new Date(day);
      d.setHours(h, m, 0, 0);
      out.push(Math.floor(d.getTime() / 1000));
    }
  return out;
}

/** Pick a time slot and pay the fee into the contract's escrow. */
export function BookModal({
  provider,
  referralId,
  onClose,
  onBooked,
}: {
  provider: Provider;
  referralId?: bigint;
  onClose: () => void;
  onBooked: () => void;
}) {
  const { account, care, run } = useSession();
  const days = useMemo(() => {
    const d0 = new Date();
    d0.setHours(0, 0, 0, 0);
    return Array.from({ length: 5 }, (_, i) => new Date(d0.getTime() + i * 86_400_000));
  }, []);
  const [day, setDay] = useState(0);
  const [taken, setTaken] = useState<Set<number>>(new Set());
  const [slot, setSlot] = useState<number | null>(null);
  // eslint-disable-next-line react-hooks/purity
  const now = Math.floor(Date.now() / 1000);
  const slots = useMemo(() => daySlots(days[day]!).filter((t) => t > now + 60), [days, day, now]);
  const fee = money(provider.fee, provider.fee_token);

  useEffect(() => {
    read(care.booked_slots({ provider: provider.account }))
      .then((r) => setTaken(new Set(r.map(Number))))
      .catch(() => setTaken(new Set()));
  }, [care, provider.account]);

  return (
    <Modal open onClose={onClose} title={`Book ${provider.name}`}>
      <p className="mb-3 text-sm text-slate-600">
        {provider.specialty} · fee <b>{fee}</b>, held in escrow by the contract until the consultation is completed. Refunded if
        you cancel before the slot or if the doctor doesn&apos;t show.
      </p>
      <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
        {days.map((d, i) => (
          <button
            key={i}
            onClick={() => {
              setDay(i);
              setSlot(null);
            }}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-sm ring-1 ${i === day ? "bg-teal-700 text-white ring-teal-700" : "bg-white text-slate-700 ring-slate-300"}`}
          >
            {i === 0 ? "Today" : d.toLocaleDateString(undefined, { weekday: "short", day: "numeric" })}
          </button>
        ))}
      </div>
      <div className="mb-4 grid grid-cols-4 gap-2">
        {slots.length === 0 && <p className="col-span-4 text-sm text-slate-500">No more slots today.</p>}
        {slots.map((s) => (
          <button
            key={s}
            disabled={taken.has(s)}
            onClick={() => setSlot(s)}
            className={`rounded-lg px-2 py-1.5 text-sm ring-1 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 disabled:line-through ${
              slot === s ? "bg-teal-700 text-white ring-teal-700" : "bg-white text-slate-700 ring-slate-300 hover:bg-teal-50"
            }`}
          >
            {new Date(s * 1000).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
          </button>
        ))}
      </div>
      <Btn
        disabled={!slot}
        onClick={async () => {
          await run(`Booked ${provider.name}`, (c) =>
            c.book_consultation({
              patient: account!,
              provider: provider.account,
              slot_start: BigInt(slot!),
              referral_id: referralId ?? null,
            }),
          );
          onBooked();
          onClose();
        }}
      >
        Pay {fee} & book
      </Btn>
    </Modal>
  );
}
