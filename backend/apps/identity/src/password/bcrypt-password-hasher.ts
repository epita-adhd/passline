import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { compare, hash } from 'bcryptjs';

/** bcrypt work factor: each step doubles the time a guess takes. */
export const BCRYPT_COST = 12;

/**
 * Hashes and checks passwords with bcrypt (cost 12). The encoded hash names its own cost
 * (`$2b$12$...`), so the cost can be raised later and old hashes still verify.
 *
 * bcrypt only reads the first 72 bytes of a password; the sign-up schema in `contracts`
 * refuses a longer one so nothing is ignored silently.
 */
@Injectable()
export class BcryptPasswordHasher {
  private dummy?: Promise<string>;

  hash(password: string): Promise<string> {
    return hash(password, BCRYPT_COST);
  }

  /**
   * Pass `undefined` for an unknown user: a dummy hash is checked instead, so the answer takes
   * as long as for a real account and the response time does not reveal which emails exist.
   */
  async verify(password: string, encoded: string | null | undefined): Promise<boolean> {
    if (!encoded) {
      this.dummy ??= this.hash(randomUUID());
      await compare(password, await this.dummy);
      return false;
    }

    try {
      return await compare(password, encoded);
    } catch {
      // Not a bcrypt hash (a corrupt row, or one made by another algorithm): nobody signs in with it
      return false;
    }
  }
}
