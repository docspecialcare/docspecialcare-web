# Security policy

DocSpecialCare is in early development and runs on **Stellar testnet only**. It has not been audited. Do not enter real medical data.

## Reporting a vulnerability

Please report vulnerabilities privately through [GitHub security advisories](https://github.com/docspecialcare/docspecialcare-web/security/advisories/new). Do not open a public issue.

Include the affected page or API route, the impact and steps to reproduce. We aim to acknowledge reports within 72 hours.

## In scope

- Plaintext medical data, record keys, encryption secret keys or wallet signatures reaching the server, logs, analytics or third parties
- An API route serving a record or wrapped key to an account the contract does not list as a viewer
- `/api/demo/sign` signing anything other than an allowed call to the configured contract by a demo persona
- XSS or injection that could read keys from the page or local storage
- Overwriting or deleting stored ciphertext, wrapped keys or chat messages

## Known limitations (tracked as issues)

- API requests are not yet authenticated with a wallet signature. Anyone can fetch ciphertext and wrapped keys for an account that is on a record's access list, or post a chat message claiming to be a party. Both are useless without the account's secret key (forged chat messages fail to decrypt), but they leak metadata.
- Demo personas derive their encryption keys from their public address, so demo data is readable by anyone. This is deliberate: demo mode is a shared public sandbox.
- The encryption key of a wallet user is cached in the browser's local storage after unlocking.
