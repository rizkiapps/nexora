import { hash, verify } from "@node-rs/argon2";

// Argon2id with OWASP-recommended minimums.
const OPTS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(plain: string) {
  return hash(plain, OPTS);
}

export async function verifyPassword(stored: string, plain: string) {
  try {
    return await verify(stored, plain);
  } catch {
    return false;
  }
}

/** Minimum password policy, shared by seed, user management and tests. */
export function passwordProblems(pw: string): string[] {
  const p: string[] = [];
  if (pw.length < 10) p.push("min10");
  if (!/[a-zA-Z]/.test(pw)) p.push("letter");
  if (!/[0-9]/.test(pw)) p.push("number");
  return p;
}
