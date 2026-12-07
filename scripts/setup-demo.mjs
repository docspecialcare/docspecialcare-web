#!/usr/bin/env node
// Creates throwaway TESTNET demo personas (patient, physician, specialist, lab,
// pharmacy): funds them with Friendbot, registers the providers, publishes each
// persona's encryption key, and writes the result to .env.local (gitignored).
//
// The personas' secret keys go only into .env.local as DEMO_SECRETS, which the
// server uses to sign demo transactions. Never commit that file, and never use
// these accounts for anything but the public testnet demo.
//
//   npm run setup:demo            # create personas, write .env.local
//   npm run setup:demo -- --force # replace existing personas
import { existsSync, readFileSync, writeFileSync } from "node:fs";

import {
  createCareClient,
  demoKeypair,
  parseAmount,
  Role,
  submit,
  TESTNET,
} from "@docspecialcare/sdk";
import { Keypair } from "@stellar/stellar-sdk";
import { basicNodeSigner } from "@stellar/stellar-sdk/contract";

const ENV = ".env.local";
const force = process.argv.includes("--force");
const network = { ...TESTNET, contractId: process.env.NEXT_PUBLIC_CONTRACT_ID || TESTNET.contractId };
const XLM = network.tokens.XLM;

const PERSONAS = [
  { label: "Patient · Amara", blurb: "Books doctors, pays into escrow, controls who sees her records." },
  {
    label: "Physician · Dr. Ada Okafor",
    blurb: "General practice. Consults, refers, orders tests, prescribes.",
    provider: { role: Role.Physician, name: "Dr. Ada Okafor", specialty: "General practice", license: "MDCN-GP-1042", fee: "5" },
  },
  {
    label: "Specialist · Dr. Tunde Bello",
    blurb: "Cardiology. Sees referred patients only.",
    provider: { role: Role.Specialist, name: "Dr. Tunde Bello", specialty: "Cardiology", license: "MDCN-CARD-2210", fee: "10" },
  },
  {
    label: "Laboratory · CityLab Diagnostics",
    blurb: "Runs ordered tests, uploads encrypted results, paid from escrow.",
    provider: { role: Role.Laboratory, name: "CityLab Diagnostics", specialty: "Haematology, chemistry", license: "MLSCN-LAB-311", fee: "3" },
  },
  {
    label: "Pharmacy · GreenCross Pharmacy",
    blurb: "Quotes and dispenses prescriptions exactly once.",
    provider: { role: Role.Pharmacy, name: "GreenCross Pharmacy", specialty: "Community pharmacy", license: "PCN-PH-778", fee: "0" },
  },
];

function readEnv() {
  if (!existsSync(ENV)) return [];
  return readFileSync(ENV, "utf8").split("\n");
}

function writeEnv(values) {
  const keep = readEnv().filter((l) => !Object.keys(values).some((k) => l.startsWith(`${k}=`)));
  while (keep.length && keep[keep.length - 1] === "") keep.pop();
  const lines = [...keep, ...Object.entries(values).map(([k, v]) => `${k}=${v}`), ""];
  writeFileSync(ENV, lines.join("\n"), { mode: 0o600 });
}

async function fund(address) {
  const r = await fetch(`https://friendbot.stellar.org/?addr=${address}`);
  if (!r.ok && !(await r.text()).includes("createAccountAlreadyExist")) throw new Error(`Friendbot failed for ${address}`);
}

async function main() {
  if (network.name !== "testnet") throw new Error("Demo personas are testnet only");
  if (!force && readEnv().some((l) => l.startsWith("DEMO_SECRETS="))) {
    console.log(`${ENV} already has demo personas. Use --force to replace them.`);
    return;
  }

  const personas = [];
  const secrets = {};
  for (const p of PERSONAS) {
    const kp = Keypair.random();
    process.stdout.write(`${p.label}: funding… `);
    await fund(kp.publicKey());

    const { signTransaction } = basicNodeSigner(kp, network.networkPassphrase);
    const care = createCareClient({ network, publicKey: kp.publicKey(), signTransaction });

    process.stdout.write("key… ");
    const enc = await demoKeypair(kp.publicKey());
    await submit(care.set_encryption_key({ account: kp.publicKey(), public_key: enc.publicKey }));

    if (p.provider) {
      process.stdout.write("register… ");
      await submit(
        care.register_provider({
          provider: kp.publicKey(),
          role: p.provider.role,
          name: p.provider.name,
          specialty: p.provider.specialty,
          license_id: p.provider.license,
          fee_token: XLM.contractId,
          fee: parseAmount(p.provider.fee, XLM.decimals),
        }),
      );
    }
    console.log("done");
    personas.push({ label: p.label, address: kp.publicKey(), blurb: p.blurb });
    secrets[kp.publicKey()] = kp.secret();
  }

  writeEnv({
    NEXT_PUBLIC_DEMO_PERSONAS: `'${JSON.stringify(personas)}'`,
    DEMO_SECRETS: `'${JSON.stringify(secrets)}'`,
  });
  console.log(`\nWrote ${personas.length} personas to ${ENV}. Restart \`npm run dev\` to pick them up.`);
  console.log("If the contract does not auto-verify providers, ask its admin to call verify_provider for each.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
