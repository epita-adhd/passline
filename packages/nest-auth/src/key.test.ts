import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { publicKeyId } from './key';

describe('publicKeyId', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const other = generateKeyPairSync('ec', { namedCurve: 'P-256' });

  it('is the same for a private key and its public key', () => {
    expect(publicKeyId(privateKey)).toBe(publicKeyId(publicKey));
    expect(publicKeyId(privateKey.export({ type: 'pkcs8', format: 'pem' }) as string)).toBe(
      publicKeyId(publicKey.export({ type: 'spki', format: 'pem' }) as string)
    );
  });

  it('differs between two keys', () => {
    expect(publicKeyId(other.publicKey)).not.toBe(publicKeyId(publicKey));
  });

  it('is short and safe to put in a header', () => {
    expect(publicKeyId(publicKey)).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});
