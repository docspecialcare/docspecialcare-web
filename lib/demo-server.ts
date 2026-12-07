// Demo mode (testnet only): lets visitors try every role without a wallet.
// The browser builds and simulates each transaction exactly as it would for
// Freighter; this module signs it with the persona's testnet key, but only if
// it is a single call to our contract with an allowed method.
import "server-only";

import { Address, Keypair, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";

import { IS_TESTNET, NETWORK } from "./config";

/** Methods a demo persona may call. Admin functions are excluded. */
export const DEMO_METHODS = new Set([
  "set_encryption_key",
  "register_provider",
  "book_consultation",
  "complete_consultation",
  "cancel_consultation",
  "refer_to_specialist",
  "order_lab_test",
  "pay_lab_order",
  "submit_lab_result",
  "issue_prescription",
  "assign_pharmacy",
  "quote_prescription",
  "pay_prescription",
  "dispense_prescription",
  "add_record",
  "grant_access",
  "revoke_access",
]);

/** Upper bound on the fee a demo transaction may carry (10 XLM, in stroops). */
const MAX_FEE = 100_000_000;

function secrets(): Record<string, string> {
  try {
    return JSON.parse(process.env.DEMO_SECRETS || "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

export class DemoRejected extends Error {}

/** Validates and signs a demo transaction. Returns the signed envelope XDR. */
export function signDemoTransaction(envelopeXdr: string): string {
  if (!IS_TESTNET) throw new DemoRejected("Demo mode is testnet only");
  const parsed = TransactionBuilder.fromXDR(envelopeXdr, NETWORK.networkPassphrase);
  if (!(parsed instanceof Transaction)) throw new DemoRejected("Fee-bump transactions are not allowed");
  const tx = parsed;

  const secret = secrets()[tx.source];
  if (!secret) throw new DemoRejected("Not a demo persona");
  if (Number(tx.fee) > MAX_FEE) throw new DemoRejected("Fee too high");
  if (tx.operations.length !== 1) throw new DemoRejected("Exactly one operation expected");

  const op = tx.operations[0]!;
  if (op.type !== "invokeHostFunction") throw new DemoRejected("Only contract calls are allowed");
  if (op.source && op.source !== tx.source) throw new DemoRejected("Operation source must be the persona");
  if (op.func.type !== "hostFunctionTypeInvokeContract") throw new DemoRejected("Only contract calls are allowed");
  const call = op.func.invokeContract;
  const contract = Address.fromScAddress(call.contractAddress).toString();
  if (contract !== NETWORK.contractId) throw new DemoRejected("Wrong contract");
  const method = call.functionName.toString();
  if (!DEMO_METHODS.has(method)) throw new DemoRejected(`Method not allowed: ${method}`);

  // Every authorization must come from the persona as the transaction source,
  // so this signature cannot authorize anything for another account.
  for (const entry of op.auth ?? []) {
    if (entry.credentials.type !== "sorobanCredentialsSourceAccount") {
      throw new DemoRejected("Unexpected authorization entry");
    }
  }

  tx.sign(Keypair.fromSecret(secret));
  return tx.toXDR();
}
