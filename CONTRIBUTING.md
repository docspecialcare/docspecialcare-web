# Contributing

Thanks for helping build DocSpecialCare. This repo is the Next.js web app. The Soroban contract and the TypeScript SDK live in their own repos under [github.com/docspecialcare](https://github.com/docspecialcare).

## Before you start

1. **Get assigned first.** During a [Drips Wave](https://www.drips.network/wave/stellar), apply for the issue in the Drips Wave app; the maintainers assign one applicant there. Outside a Wave, comment on the issue to ask for it. Please don't open a PR for an issue that is assigned to someone else.
2. If you want to make a change with no issue yet, open one first. UI changes are easier to agree on with a sketch.
3. **One issue per PR.** Link it with `Closes #<number>` and meet every item in the issue's acceptance criteria. Ask in the issue or in [Discussions](https://github.com/docspecialcare/docspecialcare-web/discussions) if anything is unclear; scope can be adjusted before you start.
4. **Response times.** During a Wave we aim to answer applications, questions and reviews within 24 hours; otherwise within a few days.
5. **AI tools** are fine, but you must have run, tested and understood everything you submit and be able to explain it in review. Untested or unexplained generated code will be closed (this is also a Drips Wave rule).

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
