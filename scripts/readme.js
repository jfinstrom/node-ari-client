/**
 * Regenerates the reference section of README.md from the upstream api-docs in
 * test/fixtures. Usage: npm run docs
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {knownTypes} = require('../lib/resources.js');

const root = path.join(__dirname, '..');
const fixture = (name) => require(`../test/fixtures/${name}.json`);
const START = '<!-- reference:start -->';
const END = '<!-- reference:end -->';

const names = fixture('resources').apis
	.map((api) => api.path.match(/\/api-docs\/(\w+)\./)[1])
	.sort();

const lower = (text) => text[0].toLowerCase() + text.slice(1);
const oneLine = (text) => (text || '').replace(/\s+/g, ' ').trim();
const code = (body) => `\`\`\`js\n${body}\n\`\`\``;

function resultName(type) {
	if (type === 'void') {
		return '';
	}
	if (type === 'binary') {
		return 'file';
	}
	const list = type.match(/^List\[(\w+)\]$/);
	if (!list) {
		return lower(type);
	}
	return lower(list[1]) + (list[1].endsWith('x') ? 'es' : 's');
}

function operation(resource, op) {
	const params = op.parameters || [];
	const required = params
		.filter((p) => p.required || p.paramType === 'path')
		.map((p) => p.name);
	const args = required.length ? `{ ${required.join(', ')} }` : '';
	const result = resultName(op.responseClass);
	const call = `await ari.${resource}.${op.nickname}(${args});`;

	const list = params.map((p) => {
		const need = required.includes(p.name) ? ', required' : '';
		return `- \`${p.name}\` (${p.dataType}${need}): ` +
			oneLine(p.description);
	});

	return [
		`##### ${resource}.${op.nickname}`,
		oneLine(op.summary),
		code(result ? `const ${result} = ${call}` : call),
		list.join('\n')
	].filter(Boolean).join('\n\n');
}

function event(name, model) {
	const props = Object.entries(model.properties || {});
	const promoted = props.filter(([, p]) => knownTypes.includes(p.type));
	let args = 'event';
	if (promoted.length === 1) {
		args += `, ${promoted[0][0]}`;
	} else if (promoted.length > 1) {
		args += ', resources';
	}
	const list = props.map(([prop, p]) => {
		const description = oneLine(p.description);
		return `- \`${prop}\` (${p.type})` +
			(description ? `: ${description}` : '');
	});

	return [
		`##### ${name}`,
		oneLine(model.description),
		code(`ari.on('${name}', (${args}) => {});`),
		list.join('\n')
	].filter(Boolean).join('\n\n');
}

function render() {
	const operations = names.map((name) => {
		const docs = fixture(name).apis
			.flatMap((api) => api.operations)
			// the event websocket is opened by ari.start()
			.filter((op) => !op.upgrade)
			.map((op) => operation(name, op));
		return `#### ${name}\n\n${docs.join('\n\n')}`;
	});
	const {models} = fixture('events');
	const events = [...models.Event.subTypes].sort()
		.map((name) => event(name, models[name]));

	return [
		START,
		'### Operations',
		...operations,
		'### ARI events',
		...events,
		END
	].join('\n\n');
}

if (require.main === module) {
	const file = path.join(root, 'README.md');
	const readme = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
	const start = readme.indexOf(START);
	const end = readme.indexOf(END);
	if (start < 0 || end < 0) {
		throw new Error('README.md is missing the reference markers');
	}
	fs.writeFileSync(file,
		readme.slice(0, start) + render() + readme.slice(end + END.length));
}

module.exports.render = render;
