// Live call monitoring. Calls an operator, who then presses 1 to listen,
// 2 to whisper, or 3 to barge in.
//
// node examples/snoop.mjs <channel id> <operator endpoint>
// or set TARGET_CHANNEL and OPERATOR_ENDPOINT, for example PJSIP/100.
//
// Monitoring calls is regulated in many places. Get the consent you need.

import { connect, safe } from './shared.mjs';

const APP = 'snoop-example';
// whisper "out" is audio played to the monitored channel
const MODES = {
	1: { spy: 'both', whisper: 'none' },
	2: { spy: 'both', whisper: 'out' },
	3: { spy: 'both', whisper: 'both' }
};
const targetId = process.argv[2] ?? process.env.TARGET_CHANNEL;
const endpoint = process.argv[3] ?? process.env.OPERATOR_ENDPOINT;

if (!targetId || !endpoint) {
	console.error('Usage: node snoop.mjs <channel id> <operator endpoint>');
	process.exit(1);
}

const ari = await connect();
const target = ari.Channel(targetId);
const operator = ari.Channel();
const bridge = ari.Bridge();
let snoop;
let done = false;
let queue = Promise.resolve();

// one change at a time, so quick key presses cannot orphan a snoop channel
const serialize = (task) => {
	queue = queue.then(safe(task));
};

// the other side may already be gone
const hangup = (channel) => channel?.hangup().catch(() => {});

async function monitor(mode) {
	if (done) {
		return;
	}
	await hangup(snoop);
	snoop = ari.Channel();
	const next = snoop;
	const entered = new Promise((resolve) => {
		next.once('StasisStart', resolve);
		next.once('StasisEnd', resolve);
	});
	await target.snoopChannel(
		{ app: APP, appArgs: 'snoop', ...MODES[mode] }, next);
	await entered;
	await bridge.addChannel({ channel: next.id });
}

const finish = () => serialize(async () => {
	if (done) {
		return;
	}
	done = true;
	await hangup(snoop);
	await hangup(operator);
	await bridge.destroy().catch(() => {});
	ari.stop();
});

operator.once('StasisStart', () => serialize(async () => {
	await bridge.create({ type: 'mixing' });
	await bridge.addChannel({ channel: operator.id });
	await monitor(1);
}));
operator.on('ChannelDtmfReceived', ({ digit }) => {
	if (Object.hasOwn(MODES, digit)) {
		serialize(() => monitor(digit));
	}
});
operator.once('StasisEnd', finish);
// also covers an operator who never answers
operator.once('ChannelDestroyed', finish);
target.once('ChannelDestroyed', finish);

await ari.start(APP);
try {
	// fails if the target does not exist, and reports when it hangs up
	await ari.applications.subscribe(
		{ applicationName: APP, eventSource: `channel:${targetId}` });
	await operator.originate({ endpoint, app: APP, appArgs: 'operator' });
} catch (err) {
	console.error(err.message);
	process.exitCode = 1;
	finish();
}
