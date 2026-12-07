import {
  ConsultStatus,
  formatAmount,
  LabStatus,
  RecordKind,
  Role,
  RxStatus,
  tokenById,
} from "@docspecialcare/sdk";

import { NETWORK } from "./config";

/** "1.5 XLM" for an amount in base units of the given token contract. */
export function money(amount: bigint | null | undefined, token: string | null | undefined): string {
  if (amount == null) return "–";
  const t = token ? tokenById(NETWORK, token) : undefined;
  return `${formatAmount(amount, t?.decimals ?? 7)} ${t?.symbol ?? "units"}`;
}

/** Contract timestamps are unix seconds. */
export const when = (secs: bigint | number) =>
  new Date(Number(secs) * 1000).toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

export const nowSecs = () => BigInt(Math.floor(Date.now() / 1000));

export const short = (addr: string) => (addr.length > 12 ? `${addr.slice(0, 5)}…${addr.slice(-4)}` : addr);

export const roleName: Record<Role, string> = {
  [Role.Physician]: "Physician",
  [Role.Specialist]: "Specialist",
  [Role.Laboratory]: "Laboratory",
  [Role.Pharmacy]: "Pharmacy",
};

export const consultStatus: Record<ConsultStatus, string> = {
  [ConsultStatus.Booked]: "Booked",
  [ConsultStatus.Completed]: "Completed",
  [ConsultStatus.Cancelled]: "Cancelled",
};

export const labStatus: Record<LabStatus, string> = {
  [LabStatus.AwaitingPayment]: "Awaiting payment",
  [LabStatus.Paid]: "Paid",
  [LabStatus.ResultReady]: "Result ready",
};

export const rxStatus: Record<RxStatus, string> = {
  [RxStatus.Issued]: "Issued",
  [RxStatus.Quoted]: "Quoted",
  [RxStatus.Paid]: "Paid",
  [RxStatus.Dispensed]: "Dispensed",
};

export const recordKind: Record<RecordKind, string> = {
  [RecordKind.ConsultNote]: "Consultation note",
  [RecordKind.ReferralLetter]: "Referral letter",
  [RecordKind.LabOrder]: "Lab test order",
  [RecordKind.LabResult]: "Lab result",
  [RecordKind.Prescription]: "Prescription",
  [RecordKind.PatientUpload]: "My upload",
};

/** Plaintext shape inside every encrypted record. Never sent anywhere unencrypted. */
export type RecordBody = {
  title: string;
  text?: string;
  tests?: string[];
  medications?: { name: string; dose: string; frequency: string; days: string }[];
  attachment?: { name: string; mime: string; dataB64: string };
};

export function fileToB64(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] || "");
    r.onerror = rej;
    r.readAsDataURL(file);
  });
}

export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
