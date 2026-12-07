import { StrKey } from "@stellar/stellar-sdk";
import { NextResponse } from "next/server";

import { canAccess } from "@/lib/chain-server";
import { addKey, recordExists, SAFE_ID } from "@/lib/store";

export const runtime = "nodejs";

// Adds a wrapped key for a new reader. Only accepted once the contract lists
// that reader (after the patient's grant_access / assign_pharmacy), and never
// overwrites an existing key.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { account, key } = (await req.json().catch(() => ({}))) as {
    account?: string;
    key?: { box?: string; nonce?: string; eph?: string };
  };
  if (!SAFE_ID.test(id) || !account || !StrKey.isValidEd25519PublicKey(account) || !key?.box || !key?.nonce || !key?.eph) {
    return NextResponse.json({ error: "Missing fields" }, { status: 400 });
  }
  const allowed = await canAccess(id, account).catch(() => false);
  if (!allowed) return NextResponse.json({ error: "Grant access on-chain first" }, { status: 403 });
  if (!(await recordExists(id).catch(() => false))) return NextResponse.json({ error: "Record not found" }, { status: 404 });
  const added = await addKey(id, account, { box: key.box, nonce: key.nonce, eph: key.eph });
  return NextResponse.json({ ok: true, existed: !added });
}
