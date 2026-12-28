/**
 *  Every operation and event of the upstream api-docs (test/fixtures), with
 *  expectations read from the raw files rather than from lib/swagger.js.
 */

'use strict';

const assert = require('node:assert');
const {once} = require('node:events');
const {describe, it, before, after} = require('node:test');
const client = require('../lib/client.js');
const resources = require('../lib/resources.js');
const mockAri = require('./mock.js');

const names = require('./fixtures/resources.json').apis.map(
	(api) => api.path.match(/\/api-docs\/(\w+)\./)[1]);
const specs = Object.fromEntries(
	names.map((name) => [name, require(`./fixtures/${name}.json`)]));

const operations = names.flatMap((resource) => specs[resource].apis.flatMap(
	(api) => api.operations.map((op) => Object.assign(
		{resource: resource, path: api.path, params: op.parameters || []}, op))));

// a value per parameter, and the request it should produce
function expected(op, args) {
	let url = `/ari${op.path}`;
	const query = [];
	let body = '';
	for (const param of op.params) {
		const value = args[param.name];
		if (value === undefined) {
			continue;
		}
		if (param.paramType === 'path') {
			url = url.replace(`{${param.name}}`, encodeURIComponent(value));
		} else if (param.paramType === 'query') {
			query.push(`${param.name}=${encodeURIComponent(value)}`);
		} else {
			body = JSON.stringify(
				['variables', 'fields'].includes(param.name) ?
					{[param.name]: value} : value);
		}
	}
	return {
		method: op.httpMethod,
		url: url + (query.length ? `?${query.join('&')}` : ''),
		body: body
	};
}

const sample = (params) => Object.fromEntries(params.map((param) => [
	param.name,
	param.paramType === 'body' ? {k: 'v'} : `${param.name}/ &x`
]));

const reply = (op) => () => ({
	body: op.responseClass.startsWith('List[') ? [] : {}
});

describe('upstream api-docs', {timeout: 20000}, () => {
	let mock;
	let ari;

	before(async () => {
		mock = await mockAri();
		ari = await client.connect(mock.url, 'user', 'secret');
		await ari.start('a');
	});
	after(async () => {
		ari.stop();
		await mock.close();
	});

	const sent = () => {
		const {method, url, body} = mock.requests.at(-1);
		return {method, url, body};
	};

	for (const op of operations) {
		it(`${op.resource}.${op.nickname}`, async () => {
			const args = sample(op.params);
			mock.reply = reply(op);
			await ari[op.resource][op.nickname](args);
			assert.deepStrictEqual(sent(), expected(op, args));
		});
	}

	it('injects instance ids into every instance operation', async () => {
		let checked = 0;
		for (const type of resources.knownTypes) {
			const id = type === 'Endpoint' ? 'PJSIP/100' : 'id-1';
			const instance = ari[type](id);
			const own = [].concat(instance._param);
			const values = type === 'Endpoint' ?
				{tech: 'PJSIP', resource: '100'} : {[instance._param]: id};

			for (const op of operations) {
				const isOwn = (param) => own.includes(param.name) &&
					(param.required || param.paramType === 'path');
				if (op.resource !== instance._resource || !op.params.some(isOwn)) {
					continue;
				}
				const args = sample(op.params.filter((param) => !isOwn(param)));
				const all = Object.assign({}, args);
				op.params.filter(isOwn).forEach((param) => {
					all[param.name] = values[param.name];
				});
				// a client generated id is passed to create operations
				const create = (instance._createMethods || {})[op.nickname];
				if (create && !create.requiresInstance) {
					all[create.param] = id;
				}

				mock.reply = reply(op);
				await instance[op.nickname](args);
				assert.deepStrictEqual(sent(), expected(op, all),
					`${type}.${op.nickname}`);
				checked += 1;
			}
		}
		assert.ok(checked > 60, `only ${checked} operations checked`);
	});

	it('delivers every event with its resources promoted', async () => {
		const models = specs.events.models;
		assert.ok(models.Event.subTypes.length >= 45);

		for (const type of models.Event.subTypes) {
			const event = {type: type, application: 'a'};
			const promoted = [];
			for (const [name, prop] of Object.entries(models[type].properties)) {
				if (resources.knownTypes.includes(prop.type)) {
					event[name] = {id: name, name: name};
					promoted.push(name);
				}
			}

			const got = once(ari, type);
			mock.send(event);
			const [received, instances] = await got;
			assert.deepStrictEqual(received, event);

			if (promoted.length === 0) {
				assert.strictEqual(instances, undefined, type);
			} else if (promoted.length === 1) {
				assert.equal(typeof instances.on, 'function', type);
			} else {
				assert.deepStrictEqual(Object.keys(instances), promoted, type);
			}
		}
	});
});
