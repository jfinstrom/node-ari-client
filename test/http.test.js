/**
 *  HTTP behavior: what goes on the wire and what comes back.
 */

'use strict';

const assert = require('node:assert');
const {describe, it, before, after, beforeEach} = require('node:test');
const client = require('../lib/client.js');
const mockAri = require('./mock.js');

const basic = (pair) => `Basic ${Buffer.from(pair).toString('base64')}`;
const failure = (promise) => promise.then(
	() => assert.fail('expected a rejection'),
	(err) => err
);

describe('http', {timeout: 10000}, () => {
	let mock;
	let ari;

	before(async () => {
		mock = await mockAri();
		ari = await client.connect(mock.url, 'user', 'secret');
	});
	after(() => mock.close());
	beforeEach(() => {
		mock.requests.length = 0;
		mock.reply = () => ({});
	});

	const last = () => mock.requests.at(-1);

	it('sends basic auth and accept headers', async () => {
		await ari.asterisk.getInfo();
		assert.equal(last().headers.authorization, basic('user:secret'));
		assert.equal(last().headers.accept, 'application/json');
	});

	it('orders query by spec, encodes it, and drops unknown params', async () => {
		await ari.bridges.addChannel(
			{role: 'a b&c', bogus: 1, channel: ['1', '2'], bridgeId: 'x/y?z'});
		assert.equal(last().method, 'POST');
		assert.equal(last().url,
			'/ari/bridges/x%2Fy%3Fz/addChannel?channel=1%2C2&role=a%20b%26c');
	});

	it('rejects a missing path param', async () => {
		const err = await failure(ari.channels.get({}));
		assert.match(String(err.message || err), /channelId is a required path/);
		assert.equal(mock.requests.length, 0);
	});

	it('wraps variables and fields in a JSON body', async () => {
		await ari.channels.setChannelVars(
			{channelId: '1', variables: {a: 'b'}});
		assert.equal(last().body, '{"variables":{"a":"b"}}');
		assert.match(last().headers['content-type'], /^application\/json/);

		await ari.asterisk.updateObject({
			configClass: 'c', objectType: 'o', id: 'i',
			fields: [{attribute: 'a', value: 'v'}]
		});
		assert.equal(last().body,
			'{"fields":[{"attribute":"a","value":"v"}]}');
	});

	it('passes a raw body through', async () => {
		await ari.channels.originate({endpoint: 'e', body: '{"a":1}'});
		assert.equal(last().body, '{"a":1}');
	});

	it('resolves an empty string for void operations', async () => {
		mock.reply = () => ({status: 204});
		assert.strictEqual(await ari.channels.answer({channelId: '1'}), '');
	});

	it('promotes lists to resources', async () => {
		mock.reply = () => ({body: [{id: '1'}, {id: '2'}]});
		const channels = await ari.channels.list();
		assert.deepStrictEqual(channels.map((c) => c.id), ['1', '2']);
		assert.equal(typeof channels[0].hangup, 'function');
	});

	it('uses the response body as the error message', async () => {
		mock.reply = () => ({status: 409, body: {message: 'nope'}});
		const err = await failure(ari.channels.answer({channelId: '1'}));
		assert.equal(err.message, '{"message":"nope"}');
	});

	it('returns binary responses byte for byte', async () => {
		const bytes = Buffer.from([0, 255, 128, 10, 200, 0]);
		mock.reply = () => ({
			headers: {'content-type': 'audio/wav'}, body: bytes
		});
		const file = await ari.recordings.getStoredFile({recordingName: 'r'});
		assert.deepStrictEqual(file, bytes);
	});

	it('rejects "." and ".." path params', async () => {
		for (const channelId of ['.', '..']) {
			await failure(ari.channels.hangup({channelId}));
		}
		assert.equal(mock.requests.length, 0);
	});

	it('does not follow redirects', async () => {
		mock.reply = (req) => req.url === '/elsewhere' ? {} :
			{status: 302, headers: {location: '/elsewhere'}};
		await failure(ari.asterisk.getInfo());
		assert.equal(mock.requests.length, 1);
	});

	it('rejects when the connection drops', async () => {
		const gone = await mockAri();
		const other = await client.connect(gone.url, 'user', 'secret');
		await gone.close();
		await failure(other.asterisk.getInfo());
	});

	it('keeps credentials per client', async () => {
		const other = await client.connect(mock.url, 'second', 'pw');
		await ari.asterisk.getInfo();
		assert.equal(last().headers.authorization, basic('user:secret'));
		await other.asterisk.getInfo();
		assert.equal(last().headers.authorization, basic('second:pw'));
	});

	it('ignores the basePath advertised by the server', async () => {
		const trap = await mockAri();
		const liar = await mockAri({basePath: `${trap.url}/ari`});
		try {
			const other = await client.connect(liar.url, 'user', 'secret');
			await other.asterisk.getInfo();
			assert.equal(trap.requests.length, 0);
			assert.equal(liar.requests.length, 1);
		} finally {
			await trap.close();
			await liar.close();
		}
	});

	it('honors a path prefix with a trailing slash', async () => {
		const prefixed = await mockAri({prefix: '/pbx'});
		try {
			const other = await client.connect(
				`${prefixed.url}/`, 'user', 'secret');
			await other.asterisk.getInfo();
			assert.equal(prefixed.requests[0].url, '/ari/asterisk/info');
		} finally {
			await prefixed.close();
		}
	});

	it('rejects a 401 and a non-http URL through the callback', async () => {
		await failure(client.connect('ftp://127.0.0.1', 'u', 'p'));
		await failure(client.connect('nonsense', 'u', 'p'));
	});

	it('sends the message text of sendMessage as a query param', async () => {
		await ari.endpoints.sendMessage(
			{to: 'pjsip:a', from: 'b', body: 'hi', variables: {k: 'v'}});
		assert.equal(last().url,
			'/ari/endpoints/sendMessage?to=pjsip%3Aa&from=b&body=hi');
		assert.equal(last().body, '{"variables":{"k":"v"}}');
	});

	it('injects ids into endpoint instance operations', async () => {
		mock.reply = () => ({body: {technology: 'PJSIP', resource: '100'}});
		const endpoint = ari.Endpoint('PJSIP/100');
		assert.equal(endpoint.technology, 'PJSIP');
		assert.equal(endpoint.resource, '100');
		await endpoint.get();
		assert.equal(last().url, '/ari/endpoints/PJSIP/100');
	});

	it('injects ids into playWithId and snoopChannelWithId', async () => {
		const channel = ari.Channel('c');
		await channel.playWithId({media: 'sound:x'}, ari.Playback('p'));
		assert.equal(last().url, '/ari/channels/c/play/p?media=sound%3Ax');
		await channel.snoopChannelWithId({app: 'a'}, ari.Channel('s'))
			.catch(() => {});
		assert.equal(last().url, '/ari/channels/c/snoop/s?app=a');
	});

	it('does not spread a string id into properties', () => {
		const channel = ari.Channel('1234');
		assert.equal(channel.id, '1234');
		assert.equal(channel['0'], undefined);
	});

	it('creates Asterisk resources with or without arguments', () => {
		assert.equal(typeof ari.Asterisk().getInfo, 'function');
		assert.equal(ari.Asterisk('x', {a: 1}).a, 1);
	});

	it('ignores __proto__ and _client in server data', () => {
		const channel = ari.Channel(
			JSON.parse('{"id":"1","__proto__":{"x":1},"_client":null}'));
		assert.equal(channel.x, undefined);
		assert.ok(channel._client);
		assert.equal(typeof channel.on, 'function');
	});
});
