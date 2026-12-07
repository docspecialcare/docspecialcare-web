#!/usr/bin/env node
// End-to-end check against a running app + testnet, doing what the browser does:
// transactions are built and simulated locally and signed by /api/demo/sign,
// records and chat go through the app's API routes.
//
//   npm run setup:demo        # once
//   npm run build && npm start
//   BASE_URL=http://localhost:3000 npm run test:e2e
import { readFileSync } from "node:fs";

import {
  createCareClient,
  demoKeypair,
  HttpRecordStore,
  careReader,
  openMessage,
  prepareRecord,
  read,
  readRecord,
  RecordKind,
  sealMessage,
  submit,
  syncShares,
  TESTNET,
} from "@docspecialcare/sdk";

const BASE = process.env.BASE_URL || "http://localhost:3000";
// Persona addresses are public (NEXT_PUBLIC_*): CI passes them in the environment,
// locally they come from .env.local.
const env = process.env.NEXT_PUBLIC_DEMO_PERSONAS ? process.env : Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^'|'$/g, "")]),
);
const personas = JSON.parse(env.NEXT_PUBLIC_DEMO_PERSONAS);
const find = (prefix) => personas.find((p) => p.label.startsWith(prefix)).address;
const network = { ...TESTNET, contractId: env.NEXT_PUBLIC_CONTRACT_ID || TESTNET.contractId };
const store = new HttpRecordStore({ baseUrl: `${BASE}/api` });

const signViaServer = async (xdr) => {
  const r = await fetch(`${BASE}/api/demo/sign`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ xdr }) });
  const j = await r.json();
  if (!r.ok) throw new Error(`demo sign: ${j.error}`);
  return { signedTxXdr: j.signedTxXdr };
};

async function actor(prefix) {
  const address = find(prefix);
  const care = createCareClient({ network, publicKey: address, signTransaction: signViaServer });
  return { address, care, reader: careReader(care), keypair: await demoKeypair(address) };
}

let step = 0;
const ok = (msg) => console.log(`  ✓ ${++step}. ${msg}`);
function assert(cond, msg) {
  if (!cond) throw new Error(`assertion failed: ${msg}`);
}

async function main() {
  const [pat, gp, spec, lab, pharm] = await Promise.all(["Patient", "Physician", "Specialist", "Laboratory", "Pharmacy"].map(actor));
  console.log(`E2E against ${BASE} · contract ${network.contractId}`);

  // the server refuses to sign anything outside the allow-list
  {
    const tx = await pat.care.set_auto_verify({ auto_verify: false });
    const r = await fetch(`${BASE}/api/demo/sign`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ xdr: tx.built.toXDR() }),
    });
    assert(r.status === 403, `admin method should be refused, got ${r.status}`);
    ok("demo signer refuses admin methods");
  }

  // Book a slot starting in ~20 s so the doctor can complete it at the end of the run.
  // Persona slots are shared between runs, so step forward past any taken one.
  const taken = new Set((await read(gp.care.booked_slots({ provider: gp.address }))).map(Number));
  let bookSlot = Math.floor(Date.now() / 1000) + 20;
  while (taken.has(bookSlot)) bookSlot += 1;
  const cid = await submit(pat.care.book_consultation({ patient: pat.address, provider: gp.address, slot_start: BigInt(bookSlot), referral_id: null }));
  ok(`patient booked consultation #${cid} (fee escrowed)`);

  // encrypted chat through the API
  {
    const gpPub = await read(pat.care.get_encryption_key({ account: gp.address }));
    const m = sealMessage("Hello doctor, I have chest pain on exertion.", pat.keypair, gpPub);
    let r = await fetch(`${BASE}/api/chat/${cid}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from: pat.address, ...m }) });
    assert(r.ok, "chat post");
    r = await fetch(`${BASE}/api/chat/${cid}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ from: lab.address, ...m }),
    });
    assert(r.status === 403, "non-party chat should be 403");
    const list = await (await fetch(`${BASE}/api/chat/${cid}`)).json();
    const patPub = await read(gp.care.get_encryption_key({ account: pat.address }));
    assert(openMessage(list.at(-1), gp.keypair, patPub)?.includes("chest pain"), "doctor decrypts chat");
    ok("encrypted chat: stored, outsider refused, doctor decrypts");
  }

  // patient uploads an encrypted record
  const up = await prepareRecord({ reader: pat.reader, store, prefix: "up", body: { title: "Allergy list", text: "Penicillin" }, readers: [pat.address] });
  await submit(pat.care.add_record({ caller: pat.address, record_id: up.id, patient: pat.address, kind: RecordKind.PatientUpload, content_hash: up.hash, consultation_id: null }));
  {
    const r = await fetch(`${BASE}/api/records/${up.id}?account=${gp.address}`);
    assert(r.status === 403, `doctor should not read before grant, got ${r.status}`);
  }
  ok("patient uploaded encrypted record; doctor refused before grant");

  await submit(pat.care.grant_access({ patient: pat.address, record_id: up.id, account: gp.address }));
  const shared = await syncShares({ reader: pat.reader, store, account: pat.address, keypair: pat.keypair });
  assert(shared >= 1, "syncShares wrapped a key");
  const seen = await readRecord({ reader: gp.reader, store, id: up.id, account: gp.address, keypair: gp.keypair });
  assert(seen.verified && seen.body.text === "Penicillin", "doctor decrypts and verifies");
  ok("grant + key sync: doctor decrypts, hash verified on-chain");

  // clinical actions: note, lab order, prescription
  const note = await prepareRecord({ reader: gp.reader, store, prefix: "note", body: { title: "Note", text: "Exertional angina?" }, readers: [pat.address, gp.address] });
  await submit(gp.care.add_record({ caller: gp.address, record_id: note.id, patient: pat.address, kind: RecordKind.ConsultNote, content_hash: note.hash, consultation_id: cid }));
  const order = await prepareRecord({ reader: gp.reader, store, prefix: "lab", body: { title: "Lab request", tests: ["Lipid profile"] }, readers: [pat.address, gp.address, lab.address] });
  const labId = await submit(gp.care.order_lab_test({ provider: gp.address, consultation_id: cid, lab: lab.address, order_record_id: order.id, order_hash: order.hash }));
  const rxRec = await prepareRecord({ reader: gp.reader, store, prefix: "rx", body: { title: "Rx", medications: [{ name: "Aspirin", dose: "75mg", frequency: "daily", days: "30" }] }, readers: [pat.address, gp.address] });
  const rxId = await submit(gp.care.issue_prescription({ prescriber: gp.address, consultation_id: cid, record_id: rxRec.id, details_hash: rxRec.hash, valid_days: 30 }));
  ok(`doctor wrote note, ordered lab #${labId}, issued Rx #${rxId}`);

  // referral: only the referred patient can book the specialist, once
  const letter = await prepareRecord({ reader: gp.reader, store, prefix: "ref", body: { title: "Referral", text: "Please assess" }, readers: [pat.address, gp.address, spec.address] });
  const refId = await submit(gp.care.refer_to_specialist({ provider: gp.address, consultation_id: cid, specialist: spec.address, letter_record_id: letter.id, letter_hash: letter.hash }));
  const specView = await readRecord({ reader: spec.reader, store, id: letter.id, account: spec.address, keypair: spec.keypair });
  assert(specView.body.text === "Please assess", "specialist reads letter");
  const specTaken = new Set((await read(spec.care.booked_slots({ provider: spec.address }))).map(Number));
  let specSlot = Math.ceil(Date.now() / 1000 / 1800) * 1800 + 2 * 86_400;
  while (specTaken.has(specSlot)) specSlot += 1800;
  let noRef = null;
  try {
    await submit(pat.care.book_consultation({ patient: pat.address, provider: spec.address, slot_start: BigInt(specSlot), referral_id: null }));
  } catch (e) {
    noRef = e;
  }
  assert(noRef?.errorName === "ReferralRequired", `specialist without referral refused, got ${noRef?.errorName ?? noRef}`);
  const specCid = await submit(pat.care.book_consultation({ patient: pat.address, provider: spec.address, slot_start: BigInt(specSlot), referral_id: refId }));
  await submit(spec.care.cancel_consultation({ caller: spec.address, consultation_id: specCid }));
  const refAfter = await read(pat.care.get_referral({ id: refId }));
  assert(refAfter.used_by_consultation === undefined || refAfter.used_by_consultation === null, "referral returned after cancel");
  ok(`referral #${refId}: booking without it refused, booked with it, specialist cancelled → refund + referral reusable`);

  // lab flow
  await submit(pat.care.pay_lab_order({ patient: pat.address, lab_order_id: labId }));
  const labView = await readRecord({ reader: lab.reader, store, id: order.id, account: lab.address, keypair: lab.keypair });
  assert(labView.body.tests[0] === "Lipid profile", "lab reads order");
  const res = await prepareRecord({ reader: lab.reader, store, prefix: "res", body: { title: "Result", text: "LDL 4.1" }, readers: [pat.address, gp.address, lab.address] });
  await submit(lab.care.submit_lab_result({ lab: lab.address, lab_order_id: labId, result_record_id: res.id, result_hash: res.hash }));
  const patRes = await readRecord({ reader: pat.reader, store, id: res.id, account: pat.address, keypair: pat.keypair });
  assert(patRes.verified && patRes.body.text === "LDL 4.1", "patient reads result");
  ok("lab paid from escrow on result; patient decrypts result");

  // pharmacy flow: assign → sync keys → quote → pay → dispense → second dispense refused
  await submit(pat.care.assign_pharmacy({ patient: pat.address, prescription_id: rxId, pharmacy: pharm.address }));
  await syncShares({ reader: pat.reader, store, account: pat.address, keypair: pat.keypair });
  const phView = await readRecord({ reader: pharm.reader, store, id: rxRec.id, account: pharm.address, keypair: pharm.keypair });
  assert(phView.body.medications[0].name === "Aspirin", "pharmacy reads Rx");
  await submit(pharm.care.quote_prescription({ pharmacy: pharm.address, prescription_id: rxId, token: network.tokens.XLM.contractId, price: 20_000_000n }));
  await submit(pat.care.pay_prescription({ patient: pat.address, prescription_id: rxId }));
  await submit(pharm.care.dispense_prescription({ pharmacy: pharm.address, prescription_id: rxId }));
  let again = null;
  try {
    await submit(pharm.care.dispense_prescription({ pharmacy: pharm.address, prescription_id: rxId }));
  } catch (e) {
    again = e;
  }
  assert(again?.errorName === "AlreadyDispensed", `second dispense refused, got ${again?.errorName ?? again}`);
  ok("pharmacy decrypts Rx, quotes, gets paid on dispense; second dispense refused");

  // complete the consultation once the slot has started
  const c = await read(gp.care.get_consultation({ id: cid }));
  const wait = Number(c.slot_start) * 1000 - Date.now() + 2000;
  if (wait > 0 && wait < 60_000) await new Promise((r) => setTimeout(r, wait));
  if (Date.now() / 1000 >= Number(c.slot_start)) {
    await submit(gp.care.complete_consultation({ provider: gp.address, consultation_id: cid }));
    ok("doctor completed the consultation; fee released from escrow");
  } else {
    await submit(pat.care.cancel_consultation({ caller: pat.address, consultation_id: cid }));
    ok("slot is in the future: patient cancelled and was refunded");
  }

  console.log(`\nAll ${step} checks passed.`);
}

main().catch((e) => {
  console.error("\nE2E FAILED:", e);
  process.exit(1);
});
