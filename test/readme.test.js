/**
 *  The README snippets must parse, and the reference must match the fixtures.
 */

'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const {it} = require('node:test');
const {render} = require('../scripts/readme.js');

const readme = fs.readFileSync(
	path.join(__dirname, '..', 'README.md'), 'utf8').replace(/\r\n/g, '\n');

it('has an up to date reference (npm run docs)', () => {
	assert.ok(readme.includes(render()));
});

it('has snippets that parse', () => {
	const AsyncFunction = (async () => {}).constructor;
	const blocks = [...readme.matchAll(/^```js\n([\s\S]*?)^```$/gm)];
	assert.ok(blocks.length > 100);

	for (const [, block] of blocks) {
		const body = block.replace(/^import .*$/gm, '');
		assert.doesNotThrow(() => new AsyncFunction(body), block);
	}
});
