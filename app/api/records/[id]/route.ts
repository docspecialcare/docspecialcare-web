import { StrKey } from "@stellar/stellar-sdk";
import { NextResponse } from "next/server";

import { canAccess } from "@/lib/chain-server";
import { getRecord, SAFE_ID } from "@/lib/store";

export const runtime = "nodejs";

// Returns the ciphertext plus the wrapped key for `account`, but only if the
// contract lists that account as a viewer. The wrapped key is useless without
// the account's own secret key, so this check limits exposure of ciphertext.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const account = new URL(req.url).searchParams.get("account");
  if (!account || !StrKey.isValidEd25519PublicKey(account)) {
    return NextResponse.json({ error: "A valid account (G...) is required" }, { status: 400 });
  }
  if (!SAFE_ID.test(id)) return NextResponse.json({ error: "Bad id" }, { status: 400 });
  let allowed = false;
  try {
    allowed = await canAccess(id, account);
  } catch (e) {
    return NextResponse.json({ error: "Chain lookup failed: " + String(e) }, { status: 502 });
  }
  if (!allowed) return NextResponse.json({ error: "Not on this record's access list" }, { status: 403 });
  const rec = await getRecord(id).catch(() => null);
  if (!rec) return NextResponse.json({ error: "Record not found" }, { status: 404 });
  return NextResponse.json({
    ciphertext: rec.ciphertext,
    nonce: rec.nonce,
    key: rec.keys[account] ?? null,
    holders: Object.keys(rec.keys),
  });
}
