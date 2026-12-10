# Jeju companion browser compatibility

`pnpm install --frozen-lockfile && pnpm run build` rebuilds the reader-only
fallback in `assets/jeju-share-compat.js`. Then rebuild the inline companion
viewer with the itinerary tools' `build-jeju-companion.mjs`.

The publisher still uses native Web Crypto. The reader first tries Web Crypto
and only then uses this bundled P-256/AES-GCM implementation. Both authenticate
the same ciphertext and associated data. Neither the itinerary nor the URL
fragment key is part of this bundle.
