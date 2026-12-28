/**
 *  Runs each example as its own process against the mock server.
 */

'use strict';

const assert = require('node:assert');
const {spawn} = require('node:child_process');
const path = require('node:path');
const {describe, it} = require('node:test');
const {setTimeout: sleep} = require('node:timers/promises');
const {pathToFileURL} = require('node:url');
const mockAri = require('./mock.js');

const root = path.join(__dirname, '..');
const preload = pathToFileURL(path.join(__dirname, 'self.mjs')).href;

async function until(check, what) {
	for (let i = 0; i < 500; i++) {
		const found = check();
		if (found) {
			return found;
		}
		await sleep(10);
	}
	assert.fail(`timed out waiting for ${what}`);
}

// answers lists like ARI would, and finishes playbacks and recordings
function fakeAsterisk(mock, stored) {
	return (req) => {
		const url = new URL(req.url, mock.url);
		const playbackId = url.searchParams.get('playbackId');
		if (playbackId) {
			setTimeout(() => mock.send({
				type: 'PlaybackFinished', playback: {id: playbackId}
			}), 20);
		}
		if (url.pathname.endsWith('/record')) {
			const name = url.searchParams.get('name');
			stored.push({name: name});
			setTimeout(() => mock.send(
				{type: 'RecordingFinished', recording: {name: name}}), 20);
		}
		if (req.method === 'DELETE' && url.pathname.includes('/stored/')) {
			stored.shift();
		}
		if (url.pathname === '/ari/recordings/stored') {
			return {body: stored};
		}
		return {body: url.pathname === '/ari/bridges' && req.method === 'GET' ?
			[] : {id: url.pathname.split('/').pop()}};
	};
}

async function run(name, scenario, args = [], env = {}, enter = true) {
	const mock = await mockAri();
	const stored = [{name: 'somebody-elses-recording'}];
	mock.reply = fakeAsterisk(mock, stored);
	const child = spawn(process.execPath,
		['--import', preload, path.join(root, 'examples', `${name}.mjs`), ...args],
		{env: {...process.env, ...env,
			ARI_URL: mock.url, ARI_USER: 'u', ARI_PASSWORD: 'p'}});
	let errors = '';
	child.stderr.on('data', (chunk) => {
		errors += chunk;
	});

	const sent = (method, pattern) => until(() => mock.requests.find(
		(req) => req.method === method && pattern.test(req.url)),
	`${method} ${pattern}\n${errors}`);
	const channel = {id: 'c1', name: 'PJSIP/1', state: 'Up'};

	try {
		await until(() => mock.sockets.length, `websocket\n${errors}`);
		if (enter) {
			mock.send({type: 'StasisStart', args: [], channel: channel});
			await sent('POST', /\/channels\/c1\/answer/);
		}
		const dtmf = (digit) => mock.send(
			{type: 'ChannelDtmfReceived', digit: digit, channel: channel});
		await scenario({mock, sent, dtmf, channel, stored});
		assert.equal(errors, '');
	} finally {
		child.kill();
		await mock.close();
	}
}

describe('examples', {timeout: 30000}, () => {
	it('example', () => run('example', async ({sent, dtmf}) => {
		await sent('POST', /play\?media=sound%3Ahello-world/);
		dtmf('3');
		await sent('POST', /play\?media=sound%3Adigits%2F3/);
		dtmf('#');
		await sent('DELETE', /\/channels\/c1$/);
	}));

	it('bridge', () => run('bridge', async ({mock, sent}) => {
		await sent('POST', /addChannel\?channel=c1/);
		await sent('POST', /\/channels\/c1\/moh/);
		mock.send({
			type: 'ChannelLeftBridge',
			channel: {id: 'c1'},
			bridge: {id: 'b1', name: 'bridge-example', channels: []}
		});
		await sent('DELETE', /\/bridges\/b1$/);
	}));

	it('device_state', () => run('device_state', async ({mock, sent}) => {
		const add = await sent('POST', /addChannel\?channel=c1/);
		const id = add.url.split('/')[3];
		mock.send({
			type: 'ChannelEnteredBridge', bridge: {id: id, channels: ['c1']}
		});
		await sent('PUT', /deviceState=BUSY/);
	}));

	it('originate', () => run('originate', async ({mock, sent}) => {
		const dial = await sent('POST', /\/channels\?endpoint=/);
		const id = new URL(dial.url, mock.url).searchParams.get('channelId');
		mock.send({type: 'StasisStart', args: ['dialed'], channel: {id: id}});
		await sent('POST', /addChannel\?channel=c1%2C/);
	}));

	it('playback', () => run('playback', async ({sent, dtmf}) => {
		await sent('POST', /play\?media=sound%3Ademo-congrats/);
		dtmf('5');
		await sent('POST', /control\?operation=pause/);
		dtmf('#');
		await sent('DELETE', /\/playbacks\//);
		await sent('DELETE', /\/channels\/c1$/);
	}));

	it('mwi records a message', () => run('mwi', async ({sent, dtmf}) => {
		await sent('POST', /play\?media=sound%3Avm-leavemsg/);
		dtmf('5');
		await sent('POST', /record\?name=mwi-example-/);
		await sent('PUT', /newMessages=1/);
		await sent('DELETE', /\/channels\/c1$/);
	}));

	it('snoop switches modes without orphans', () => run('snoop',
		async ({mock, sent}) => {
			const dial = await sent('POST', /\/channels\?endpoint=/);
			const id = new URL(dial.url, mock.url).searchParams.get('channelId');
			const operator = {id: id};
			const snoops = () => mock.requests.filter(
				(req) => req.url.includes('/channels/t1/snoop'));
			const enter = async (count) => {
				const req = await until(() => snoops()[count - 1], 'snoop');
				const snoopId = new URL(req.url, mock.url)
					.searchParams.get('snoopId');
				mock.send({type: 'StasisStart', args: ['snoop'],
					channel: {id: snoopId}});
				await sent('POST', new RegExp(`addChannel\\?channel=${snoopId}`));
				return snoopId;
			};

			mock.send({type: 'StasisStart', args: ['operator'],
				channel: operator});
			const first = await enter(1);
			assert.match(snoops()[0].url, /spy=both&whisper=none/);
			mock.send({type: 'ChannelDtmfReceived', digit: '3',
				channel: operator});
			await sent('DELETE', new RegExp(`/channels/${first}$`));
			const second = await enter(2);
			assert.match(snoops()[1].url, /spy=both&whisper=both/);
			mock.send({type: 'ChannelDestroyed', channel: {id: 't1'}});
			await sent('DELETE', new RegExp(`/channels/${second}$`));
			await sent('DELETE', new RegExp(`/channels/${id}$`));
			await sent('DELETE', /\/bridges\//);
		}, ['t1', 'PJSIP/100'], {}, false));

	for (const [mode, request] of [
		['redirect', /\/channels\/c1\/redirect\?endpoint=PJSIP%2F200/],
		['dialplan', /\/channels\/c1\/continue\?context=from-internal&extension=/],
		['refer', /\/endpoints\/refer\?to=pjsip%3A100&from=/]
	]) {
		it(`call_transfer ${mode}`, () => run('call_transfer',
			async ({mock, sent, channel}) => {
				mock.send({type: 'StasisStart', args: [], channel: channel});
				await sent('POST', request);
			}, [mode, 'PJSIP/200'],
			{TRANSFER_TO: 'pjsip:100', TRANSFER_FROM: 'pjsip:ari'}, false));
	}

	it('mwi only deletes its own recordings', () => run('mwi',
		async ({sent, dtmf, stored, mock}) => {
			await sent('POST', /play\?media=sound%3Avm-leavemsg/);
			dtmf('6');
			await sent('POST', /play\?media=sound%3Avm-nomore/);
			assert.ok(!mock.requests.some((req) => req.method === 'DELETE'));
			assert.equal(stored.length, 1);
		}));
});
