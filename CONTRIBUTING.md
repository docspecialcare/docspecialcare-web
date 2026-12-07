# Contributing

Thanks for helping build DocSpecialCare. This repo is the Next.js web app. The Soroban contract and the TypeScript SDK live in their own repos under [github.com/docspecialcare](https://github.com/docspecialcare).

## Before you start

1. Choose an open issue and comment that you'd like to take it. Wait until it's assigned before starting.
2. If you want to make a change with no issue yet, open one first. UI changes are easier to agree on with a sketch.

## Setup

Node 22.12 or newer, and the [Freighter](https://freighter.app) extension set to testnet if you want to use a wallet.

```bash
npm install
cp .env.example .env.local      # optional: everything has testnet defaults
npm run setup:demo              # optional: creates demo personas in .env.local
npm run dev
```

## Making a change

- Keep a PR to one issue, and include before/after screenshots for UI changes.
- Run `npm run lint && npm run typecheck && npm run build`.
- If you change contract calls, API routes or anything about encryption, run the end-to-end check against testnet:
  `npm run build && npm start`, then `BASE_URL=http://localhost:3000 npm run test:e2e` in another terminal.
- Contract logic belongs in the contracts repo and reusable client code in the SDK. The app should stay a thin UI over both.

## Privacy rules

- Medical content is encrypted in the browser with the SDK before it leaves the page. The server and the chain never see plaintext.
- Never log, store or send secret keys, record keys or the wallet signature used to derive the encryption key.
- API routes must check access against the contract (`can_access`, consultation parties), never trust the request body.
- Use demo personas or made-up data in issues, screenshots and tests.

## Code of conduct

Be respectful and constructive. Harassment of any kind is not tolerated.

## License

Your contributions are licensed under [Apache-2.0](LICENSE).
