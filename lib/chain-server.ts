// Read-only contract access for API routes. Simulation only: nothing is signed.
import "server-only";

import { createCareClient, read } from "@docspecialcare/sdk";

import { NETWORK } from "./config";

const care = createCareClient({ network: NETWORK });

export async function canAccess(recordId: string, account: string): Promise<boolean> {
  return read(care.can_access({ record_id: recordId, account }));
}

/** [patient, provider] of a consultation, or null if it doesn't exist. */
export async function consultationParties(id: bigint): Promise<[string, string] | null> {
  const c = await read(care.get_consultation({ id }));
  return c ? [c.patient, c.provider] : null;
}
