import { NextResponse } from "next/server";

import { consultationParties } from "@/lib/chain-server";
import { appendChat, getChat } from "@/lib/store";

export const runtime = "nodejs";

const validId = (cid: string) => /^\d{1,19}$/.test(cid);

// Messages are end-to-end encrypted between patient and provider; this route
// stores ciphertext only.
export async function GET(_req: Request, { params }: { params: Promise<{ cid: string }> }) {
  const { cid } = await params;
  if (!validId(cid)) return NextResponse.json({ error: "Bad id" }, { status: 400 });
  return NextResponse.json(await getChat(cid).catch(() => []));
}

export async function POST(req: Request, { params }: { params: Promise<{ cid: string }> }) {
  const { cid } = await params;
  if (!validId(cid)) return NextResponse.json({ error: "Bad id" }, { status: 400 });
  const { from, box, nonce } = (await req.json().catch(() => ({}))) as { from?: string; box?: string; nonce?: string };
  const parties = await consultationParties(BigInt(cid)).catch(() => null);
  if (!parties) return NextResponse.json({ error: "Consultation not found" }, { status: 404 });
  if (!from || !parties.includes(from)) return NextResponse.json({ error: "Not a party to this consultation" }, { status: 403 });
  if (typeof box !== "string" || box.length > 20000 || typeof nonce !== "string" || nonce.length > 64) {
    return NextResponse.json({ error: "Bad message" }, { status: 400 });
  }
  await appendChat(cid, { from, box, nonce, at: Date.now() });
  return NextResponse.json({ ok: true });
}
