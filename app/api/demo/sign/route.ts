import { NextResponse } from "next/server";

import { DemoRejected, signDemoTransaction } from "@/lib/demo-server";

export const runtime = "nodejs";

// Signs a demo persona's transaction (testnet only). See lib/demo-server.ts for the checks.
export async function POST(req: Request) {
  const { xdr } = (await req.json().catch(() => ({}))) as { xdr?: string };
  if (typeof xdr !== "string" || xdr.length > 100_000) return NextResponse.json({ error: "xdr required" }, { status: 400 });
  try {
    return NextResponse.json({ signedTxXdr: signDemoTransaction(xdr) });
  } catch (e) {
    const status = e instanceof DemoRejected ? 403 : 400;
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status });
  }
}
