import { TESTNET, type NetworkConfig } from "@docspecialcare/sdk";

/** Network + contract the app talks to. Defaults to the public testnet deployment. */
export const NETWORK: NetworkConfig = {
  ...TESTNET,
  contractId: process.env.NEXT_PUBLIC_CONTRACT_ID || TESTNET.contractId,
  rpcUrl: process.env.NEXT_PUBLIC_RPC_URL || TESTNET.rpcUrl,
};

export const IS_TESTNET = NETWORK.name === "testnet";

const EXPLORER = NETWORK.explorerUrl ?? "https://stellar.expert/explorer/testnet";
export const txLink = (hash: string) => `${EXPLORER}/tx/${hash}`;
export const accountLink = (id: string) => `${EXPLORER}/${id.startsWith("C") ? "contract" : "account"}/${id}`;

/** Demo personas (testnet only). Their secret keys live server-side in DEMO_SECRETS. */
export type Persona = { label: string; address: string; blurb: string };
export const DEMO_PERSONAS: Persona[] = (() => {
  try {
    return IS_TESTNET ? (JSON.parse(process.env.NEXT_PUBLIC_DEMO_PERSONAS || "[]") as Persona[]) : [];
  } catch {
    return [];
  }
})();

export const SOURCE_URL = "https://github.com/docspecialcare";
export const DOCS_URL = "https://github.com/docspecialcare/docspecialcare-sdk/blob/main/docs/design.md";
export const ROADMAP_URL = "https://github.com/docspecialcare/.github/blob/main/ROADMAP.md";
export const CONTRIBUTE_URL =
  "https://github.com/issues?q=org%3Adocspecialcare+is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22";

/** Project links shown on the landing page and in the app header. */
export const PROJECT_LINKS = [
  { label: "How it works", href: DOCS_URL },
  { label: "Roadmap", href: ROADMAP_URL },
  { label: "Contribute", href: CONTRIBUTE_URL },
  { label: "GitHub", href: SOURCE_URL },
];
