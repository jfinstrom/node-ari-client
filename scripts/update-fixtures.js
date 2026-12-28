/**
 * Copies the upstream ARI api-docs into test/fixtures.
 * Usage: node scripts/update-fixtures.js [commit-sha]
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const repo = 'asterisk/asterisk';
const fixtures = path.join(__dirname, '..', 'test', 'fixtures');

async function get(url) {
	const res = await fetch(url, {headers: {'user-agent': 'ari-client'}});
	if (!res.ok) {
		throw new Error(`${res.status} ${url}`);
	}
	return res.text();
}

async function main() {
	const sha = process.argv[2] || JSON.parse(
		await get(`https://api.github.com/repos/${repo}/commits/master`)
	).sha;
	const base = `https://raw.githubusercontent.com/${repo}/${sha}/rest-api`;

	const resources = await get(`${base}/resources.json`);
	fs.writeFileSync(path.join(fixtures, 'resources.json'), resources);
	for (const api of JSON.parse(resources).apis) {
		const name = api.path.match(/\/api-docs\/(\w+)\./)[1];
		fs.writeFileSync(
			path.join(fixtures, `${name}.json`),
			await get(`${base}/api-docs/${name}.json`)
		);
	}
	fs.writeFileSync(path.join(fixtures, 'UPSTREAM'), `${repo}@${sha}\n`);
	console.log(sha);
}

main().catch((err) => {
	console.error(err.message);
	process.exitCode = 1;
});
