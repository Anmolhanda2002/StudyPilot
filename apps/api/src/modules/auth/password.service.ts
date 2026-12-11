import argon2 from 'argon2';

/**
 * Argon2id with OWASP-recommended parameters (19 MiB memory, 2 iterations, 1 lane).
 * `needsRehash` lets us transparently upgrade hashes when parameters change.
 */
const OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, OPTIONS);
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

export function passwordNeedsRehash(hash: string): boolean {
  return argon2.needsRehash(hash, OPTIONS);
}

// Pre-computed hash used to keep login timing uniform when the email does not exist.
let dummyHash: Promise<string> | null = null;
export async function burnPasswordVerification(password: string): Promise<void> {
  dummyHash ??= hashPassword('timing-equalisation-placeholder');
  await verifyPassword(await dummyHash, password);
}
