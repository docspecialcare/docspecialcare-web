# DocSpecialCare web

[![CI](https://github.com/docspecialcare/docspecialcare-web/actions/workflows/ci.yml/badge.svg)](https://github.com/docspecialcare/docspecialcare-web/actions/workflows/ci.yml) [![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE) [![Live demo](https://img.shields.io/badge/demo-testnet-0f766e.svg)](https://docspecialcare-web.vercel.app) [![Stellar Wave](https://img.shields.io/badge/Drips-Stellar%20Wave-6b21a8.svg)](https://www.drips.network/wave/stellar)

The web app for DocSpecialCare: one care pathway from a general physician to a specialist, lab tests and the pharmacy, with payments escrowed by a Soroban smart contract on Stellar and medical records end-to-end encrypted in the browser.

- **Patients** book a physician by time slot and pay in XLM or USDC into escrow. They use referrals to book specialists, pay for lab tests and prescriptions, and decide who can open each record.
- **Physicians and specialists** consult over encrypted chat and private video, write notes, refer, order tests and issue prescriptions. They are paid from escrow when they complete the consultation.
- **Laboratories** see paid orders, upload encrypted results and are paid on delivery.
- **Pharmacies** quote, get paid and dispense each prescription exactly once. Anyone can verify a prescription on-chain.

Part of [github.com/docspecialcare](https://github.com/docspecialcare):

| Repo | What |
| --- | --- |
| [docspecialcare-contracts](https://github.com/docspecialcare/docspecialcare-contracts) | Soroban contract: escrow, referrals, lab orders, prescriptions, record access lists |
| [docspecialcare-sdk](https://github.com/docspecialcare/docspecialcare-sdk) | TypeScript client and browser encryption |
| **docspecialcare-web** | This app |

**Live demo (testnet):** https://docspecialcare-web.vercel.app. Pick a demo persona, or connect Freighter on testnet.

> Testnet prototype. Not audited, not for real medical use.

## Screenshots

![A 45-second walkthrough of the live demo: booking with escrow, encrypted chat, a verified record, the physician and pharmacy views](docs/demo.gif)


| Patient dashboard | Encrypted record, verified against Stellar |
| --- | --- |
| ![Patient dashboard](docs/screenshots/patient.png) | ![Decrypted lab result](docs/screenshots/record.png) |
| **Physician dashboard** | **Pharmacy: quote, dispense once, verify** |
| ![Physician dashboard](docs/screenshots/physician.png) | ![Pharmacy dashboard](docs/screenshots/pharmacy.png) |

## How it works

```
browser ── Freighter signs ──▶ Soroban contract (escrow, referrals, Rx, access lists, sha-256 of each record)
   │
   └── encrypts with @docspecialcare/sdk ──▶ /api/records, /api/chat (ciphertext only)
                                              └── record reads checked against can_access on-chain
```

Requests are not yet authenticated with a wallet signature, so the server can't prove who is asking; chat history is readable by anyone who knows a consultation id (ciphertext only). Tracked in [#1](https://github.com/docspecialcare/docspecialcare-web/issues/1); see the [design doc](https://github.com/docspecialcare/docspecialcare-sdk/blob/main/docs/design.md) for the full threat model.

- Every record (note, referral letter, lab order and result, prescription, upload) is sealed in the browser with a fresh key. That key is wrapped for each reader's x25519 public key, published on-chain with `set_encryption_key`.
- The contract stores only the record id, the sha-256 of the ciphertext and who may read it. Readers check the hash before showing anything.
- When a patient grants access (or sends a prescription to a pharmacy), their browser re-wraps the record key for the new reader (`syncShares`).
- A wallet user's encryption key is derived from a Freighter signature over a fixed message, so it is the same on every device and nothing needs backing up.
- Chat messages are sealed between patient and provider. The Jitsi room name is derived from their shared secret, so only the two parties can compute it.

## Quick start

Node 22.12 or newer.

```bash
npm install
npm run dev            # http://localhost:3000
```

It talks to the public testnet deployment by default, so no configuration is needed. To use a wallet, install [Freighter](https://freighter.app) and set it to testnet. The app offers Friendbot funding for new accounts.

### Demo personas (optional)

To try every role without a wallet:

```bash
npm run setup:demo     # creates 5 funded testnet personas, writes them to .env.local
npm run dev
```

The server signs demo transactions with the personas' keys from `DEMO_SECRETS`, but only single calls to the configured contract with an allowed method (see `lib/demo-server.ts`). Demo personas are a shared public sandbox: their encryption keys are derived from their addresses, so **anyone can read demo data**.

## Configuration

All optional. See `.env.example`.

| Variable | Default | |
| --- | --- | --- |
| `NEXT_PUBLIC_CONTRACT_ID` | public testnet deployment | Your own contract (see the contracts repo) |
| `NEXT_PUBLIC_RPC_URL` | `https://soroban-testnet.stellar.org` | |
| `BLOB_READ_WRITE_TOKEN` | – | Store ciphertext in Vercel Blob. Without it, files go to `./data` (development only) |
| `NEXT_PUBLIC_DEMO_PERSONAS` / `DEMO_SECRETS` | – | Written by `npm run setup:demo`. Testnet only. Never commit them |

## Scripts

| | |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint`, `npm run typecheck` | Checks run in CI |
| `npm run setup:demo` | Create demo personas on testnet |
| `npm run test:e2e` | Full journey against a running app on testnet: booking, chat, records, referral, lab, pharmacy |

## Project layout

```
app/page.tsx              landing page
app/app/page.tsx          sign-in, role routing, key + funding banners, activity log
app/api/records/...       ciphertext store; reads gated by can_access on-chain
app/api/chat/[cid]        sealed chat messages; posts gated by consultation parties
app/api/demo/sign         demo-mode signer (testnet only)
components/session.tsx    Freighter or demo signing, encryption key, contract client
components/patient.tsx    patient dashboard
components/clinician.tsx  physician / specialist dashboard
components/partners.tsx   lab and pharmacy dashboards, provider registration
lib/                      config, formatting, server-side store and chain reads
```

## Deploying

Any Node host works. Maintainers: see [docs/operations.md](docs/operations.md) for the weekly demo health check and recovering from a testnet reset. On Vercel, add a Blob store (private) so `BLOB_READ_WRITE_TOKEN` is set, and leave the demo variables unset unless you want public demo personas on testnet.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and the issues labelled `good first issue`. Report vulnerabilities privately (see [SECURITY.md](SECURITY.md)).

## Roadmap

See the [project roadmap](https://github.com/docspecialcare/.github/blob/main/ROADMAP.md) and the issues labelled `good first issue`.

## License

[Apache-2.0](LICENSE)
