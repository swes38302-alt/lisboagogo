const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const viewer = path.join(__dirname, '../jeju.html');
const directive = /(<meta http-equiv="Content-Security-Policy" content="[^"\r\n]*?; script-src )((?:'sha256-[A-Za-z0-9+/]{43}=' ?)+)(;)/;

function viewerPolicy(html) {
    const match = directive.exec(html);
    assert.ok(match, 'Jeju viewer must retain a hash-only inline script policy');
    const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
    assert.ok(scripts.length > 0 && scripts.every(script => script[0].startsWith('<script>')), 'Expected inline viewer scripts');
    const expected = scripts.map(([, source]) => {
        // Browsers normalize CRLF/CR in the HTML input stream before parsing.
        const digest = createHash('sha256').update(source.replace(/\r\n?/g, '\n')).digest('base64');
        return `'sha256-${digest}'`;
    }).join(' ');
    return { actual: match[2], expected };
}

function checkViewer(html = fs.readFileSync(viewer, 'utf8')) {
    const { actual, expected } = viewerPolicy(html);
    if (actual !== expected) throw new Error('Jeju viewer CSP is out of date. Run node tools/check-jeju-viewer.cjs --write and verify the page in a browser.');
}

if (require.main === module) {
    const html = fs.readFileSync(viewer, 'utf8');
    if (process.argv.includes('--write')) {
        const { actual, expected } = viewerPolicy(html);
        if (actual !== expected) fs.writeFileSync(viewer, html.replace(directive, (_, before, old, after) => before + expected + after));
    }
    checkViewer();
    console.log('Jeju viewer: all inline scripts match the strict CSP.');
}

module.exports = { checkViewer };
