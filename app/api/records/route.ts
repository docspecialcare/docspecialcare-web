import { StrKey } from "@stellar/stellar-sdk";
import { NextResponse } from "next/server";

import { putRecord, recordExists, SAFE_ID } from "@/lib/store";

export const runtime = "nodejs";
const MAX_BYTES = 4_400_000; // Vercel's request body limit is 4.5 MB

type Body = {
  id: string;
  v?: number;
  ciphertext: string;
  nonce: string;
  keys: Record<string, { box: string; nonce: string; eph: string }>;
};

// Upload a sealed (encrypted) record. The uploader's on-chain transaction that
// points to it follows right after; until then nobody is on its access list.
export async function POST(req: Request) {
  const text = await req.text();
  if (text.length > MAX_BYTES) return NextResponse.json({ error: "Record too large (max 3 MB file)" }, { status: 413 });
  let body: Body;
  try {
    body = JSON.parse(text) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.id || !SAFE_ID.test(body.id) || !body.ciphertext || !body.nonce || !body.keys) {
    return NextResponse.json({ error: "Missing or invalid fields" }, { status: 400 });
  }
  const accounts = Object.keys(body.keys);
  if (!accounts.length || accounts.length > 20 || !accounts.every((a) => StrKey.isValidEd25519PublicKey(a))) {
    return NextResponse.json({ error: "Invalid key holders" }, { status: 400 });
  }
  try {
    if (await recordExists(body.id)) return NextResponse.json({ error: "Record exists" }, { status: 409 });
    await putRecord({ id: body.id, ciphertext: body.ciphertext, nonce: body.nonce, keys: body.keys, created_at: Date.now() });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
