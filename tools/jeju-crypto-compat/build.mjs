import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const curves = require.resolve('@noble/curves/nist.js');
const hashes = createRequire(curves).resolve('@noble/hashes/sha2.js');
const licenses = await Promise.all([
  require.resolve('@noble/ciphers/aes.js'), curves, hashes
].map(entry => readFile(join(dirname(entry), 'LICENSE'), 'utf8')));
const { outputFiles: [bundle] } = await build({
  entryPoints: ['entry.mjs'], bundle: true, format: 'iife', platform: 'browser',
  target: ['safari14', 'chrome88'], minify: true, legalComments: 'eof', write: false
});
await writeFile(new URL('../../assets/jeju-share-compat.js', import.meta.url),
  '/*! Reader-only P-256/AES-GCM fallback, bundled from @noble/curves and @noble/ciphers. */\n' +
  bundle.text + '\n/*!\n' + licenses.join('\n') + '\n*/\n');
