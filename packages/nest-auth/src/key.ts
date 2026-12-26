import { createHash, createPublicKey, KeyObject } from 'node:crypto';

/**
 * A short identifier of a signing key: the SHA-256 of its public half. The identity service puts
 * it in the `kid` header of the tokens it signs, so a verifier that one day reads a key set can
 * tell which key signed a token. It accepts the private key, or the public key, in PEM or as a
 * `KeyObject`: both give the same identifier.
 */
export function publicKeyId(key: string | Buffer | KeyObject): string {
  // `createPublicKey` takes a private key or a PEM, but refuses a public KeyObject
  const publicKey = key instanceof KeyObject && key.type === 'public' ? key : createPublicKey(key);
  return createHash('sha256')
    .update(publicKey.export({ type: 'spki', format: 'der' }))
    .digest('base64url');
}
