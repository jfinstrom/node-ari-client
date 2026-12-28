/**
 *  Websocket lifecycle and hostile input.
 */

'use strict';

const assert = require('node:assert');
const {once} = require('node:events');
const {describe, it, beforeEach, afterEach} = require('node:test');
const {setTimeout: sleep} = require('node:timers/promises');
const client = require('../lib/client.js');
const mockAri = require('./mock.js');

describe('websocket', {timeout: 10000}, () => {
	let mock;
	let ari;

	beforeEach(async () => {
		mock = await mockAri();
		ari = await client.connect(mock.url, 'user', 'p&ss');
	});
	afterEach(async () => {
		try {
			ari.stop();
		} catch (err) {
			// a failed test may leave the client unstoppable
		}
		await mock.close();
	});

	const next = (name) => once(ari, name);

	it('authenticates by header, not by URL', async () => {
		await ari.start('app');
		assert.ok(!mock.upgrades[0].url.includes('api_key'));
		assert.equal(mock.upgrades[0].headers.authorization,
			`Basic ${Buffer.from('user:p&ss').toString('base64')}`);
	});

	it('encodes application names', async () => {
		await ari.start(['a&subscribeAll=true', 'b c']);
		const params = new URL(mock.upgrades[0].url, mock.url).searchParams;
		assert.equal(params.get('app'), 'a&subscribeAll=true,b c');
		assert.equal(params.get('subscribeAll'), null);
	});

	it('sends subscribeAll', async () => {
		await ari.start('a', true);
		assert.match(mock.upgrades[0].url, /subscribeAll=true/);
	});

	it('emits unknown event types instead of crashing', async () => {
		await ari.start('a');
		const got = next('BrandNewEvent');
		mock.send({type: 'BrandNewEvent'});
		assert.equal((await got)[0].type, 'BrandNewEvent');
	});

	it('drops bad messages and reports them', async () => {
		await ari.start('a');
		for (const bad of ['', '{oops', 'null', '7']) {
			const got = next('WebSocketMessageError');
			mock.send(bad);
			await got;
		}
	});

	it('rejects a pending start() on stop()', async () => {
		const connecting = ari.start('a');
		ari.stop();
		await assert.rejects(Promise.resolve(connecting), /stopped before/);

		await mock.close();
		const backingOff = next('WebSocketReconnecting');
		const retrying = assert.rejects(
			Promise.resolve(ari.start('a')), /stopped before/);
		await backingOff;
		ari.stop();
		await retrying;
	});

	it('never emits a server supplied "error" event', async () => {
		await ari.start('a');
		const got = next('*');
		mock.send({type: 'error'});
		await got;
	});

	it('survives a resource without an id', async () => {
		await ari.start('a');
		const got = next('StasisEnd');
		ari.Channel('1').on('StasisEnd', () => {});
		mock.send({type: 'StasisEnd', channel: {}});
		await got;
	});

	it('allows stop() and ping() at any time', async () => {
		ari.ping();
		ari.stop();
		const started = ari.start('a');
		ari.ping();
		await started;
		const pong = next('pong');
		ari.ping();
		await pong;
	});

	it('does not reconnect after stop() during backoff', async () => {
		await ari.start('a');
		const reconnecting = next('WebSocketReconnecting');
		mock.sockets[0].terminate();
		await reconnecting;
		ari.stop();
		await sleep(500);
		assert.equal(mock.sockets.length, 1);
	});

	it('closes every socket on stop()', async () => {
		await ari.start('a');
		await ari.start('b');
		const closed = mock.sockets.map((socket) => once(socket, 'close'));
		ari.stop();
		await Promise.all(closed);
		await sleep(300);
		assert.equal(mock.sockets.length, 2);
	});

	it('gives up after the maximum retries', async (t) => {
		const gaveUp = next('WebSocketMaxRetries');
		t.mock.timers.enable({apis: ['setTimeout']});
		const tick = setInterval(() => t.mock.timers.tick(10000), 20);
		mock.close();
		try {
			await assert.rejects(
				Promise.resolve(ari.start('a')), /WebSocketMaxRetries/);
			await gaveUp;
		} finally {
			clearInterval(tick);
		}
	});
});
