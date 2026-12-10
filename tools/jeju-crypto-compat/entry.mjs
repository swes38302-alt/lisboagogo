import { p256 } from '@noble/curves/nist.js';
import { gcm } from '@noble/ciphers/aes.js';

// Reader-only fallback: use the same P-256 shared X coordinate and authenticated
// AES-GCM format as Web Crypto. Never change ciphertext, tag or AAD handling.
globalThis.JejuShareCompat = {
  decrypt(secret, x, y, nonce, aad, ciphertext) {
    const peer = new Uint8Array(65);
    peer[0] = 4;
    peer.set(x, 1);
    peer.set(y, 33);
    const compressed = p256.getSharedSecret(secret, peer, true);
    return gcm(compressed.subarray(1), nonce, aad).decrypt(ciphertext);
  }
};
