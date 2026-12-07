# Operating the public testnet demo

The live demo (https://docspecialcare-web.vercel.app) runs against a shared contract on Stellar testnet. This page is for maintainers.

## Weekly health check

[`.github/workflows/demo-health.yml`](../.github/workflows/demo-health.yml) runs every Monday (and on demand from the Actions tab). It:

1. extends the time to live of the contract instance and its code, using a throwaway Friendbot-funded key (extending a TTL needs no admin rights), so the demo is not archived during quiet weeks;
2. checks that the site responds;
3. runs `npm run test:e2e` against the live site: booking, chat, records, referral, lab, pharmacy and completion. This also refreshes the demo personas' on-chain entries.

A failed run emails the maintainers. The persona addresses come from the repository variable `DEMO_PERSONAS` (public addresses only; the secret keys live only in the deployment's `DEMO_SECRETS`).

GitHub disables scheduled workflows in a public repository after 60 days without activity. If that happens, re-enable it in the Actions tab.

## After an upgrade

New contract code gets only the minimum time to live. Extend it right after `upgrade`, or the first booking pays its rent and the demo signer refuses it ("Fee too high"). See the contracts README, "Upgrading a deployment to a release".

## After a testnet reset

Stellar resets testnet from time to time, which deletes every account, contract and asset. The health check then fails. To bring the demo back (about 15 minutes):

```bash
# 1. Admin account: same key, recreated by Friendbot
stellar keys fund dsc-admin --network testnet

# 2. Asset contracts. Their ids are derived from the asset and network, so they stay the same;
#    "already exists" errors are fine.
stellar contract asset deploy --network testnet --source dsc-admin --asset native
stellar contract asset deploy --network testnet --source dsc-admin \
  --asset USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5
XLM_SAC=$(stellar contract id asset --network testnet --asset native)
USDC_SAC=$(stellar contract id asset --network testnet --asset USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5)

# 3. Deploy the latest contract release (verified build) and extend its code
gh release download -R docspecialcare/docspecialcare-contracts --pattern 'docspecialcare_v*.wasm'
gh attestation verify docspecialcare_v*.wasm -R docspecialcare/docspecialcare-contracts
CONTRACT=$(stellar contract deploy --network testnet --source dsc-admin --wasm docspecialcare_v*.wasm -- \
  --admin "$(stellar keys address dsc-admin)" --auto_verify true --tokens "[\"$XLM_SAC\",\"$USDC_SAC\"]")
stellar contract extend --network testnet --source dsc-admin --durability persistent --ledgers-to-extend 535679 \
  --wasm-hash "$(sha256sum docspecialcare_v*.wasm | cut -d' ' -f1)"
echo "$CONTRACT"

# 4. New demo personas for the new contract (in docspecialcare-web)
echo "NEXT_PUBLIC_CONTRACT_ID=$CONTRACT" >> .env.local
npm run setup:demo -- --force
```

5. On Vercel (production and preview), set `NEXT_PUBLIC_CONTRACT_ID` to the new id and replace `NEXT_PUBLIC_DEMO_PERSONAS` and `DEMO_SECRETS` (sensitive) with the values from `.env.local`. Then redeploy.
6. Update the GitHub variable: `gh variable set DEMO_PERSONAS -R docspecialcare/docspecialcare-web --body '<NEXT_PUBLIC_DEMO_PERSONAS value>'`, and run the health check by hand.
7. Follow-up PRs: update `TESTNET.contractId` in the SDK (`src/network.ts`) and the contract address in the contracts README, then drop `NEXT_PUBLIC_CONTRACT_ID` from Vercel once the web app uses the new SDK.

Circle's testnet USDC depends on Circle recreating its issuer after a reset. Until then, `USDC_SAC` deploys but nobody holds USDC; XLM payments are unaffected.

Records stored in Vercel Blob before the reset no longer match any on-chain record. They are ciphertext and harmless, and can be deleted from the Blob store.
