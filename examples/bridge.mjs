// Puts callers in a shared holding bridge with music on hold, and removes the
// bridge when the last one leaves.
//
// exten => 7000,1,Stasis(bridge-example)

import { connect, safe } from './shared.mjs';

const NAME = 'bridge-example';
const ari = await connect();
let pending;

async function findOrCreate() {
	const bridges = await ari.bridges.list();
	return bridges.find((bridge) => bridge.name === NAME) ??
		ari.Bridge().create({ type: 'holding', name: NAME });
}

// callers arriving together must not create two bridges
function holdingBridge() {
	pending ??= Promise.resolve(findOrCreate()).finally(() => {
		pending = undefined;
	});
	return pending;
}

ari.on('StasisStart', safe(async (event, channel) => {
	await channel.answer();
	const bridge = await holdingBridge();
	await bridge.addChannel({ channel: channel.id });
	await channel.startMoh();
}));

ari.on('ChannelLeftBridge', safe(async ({ bridge }) => {
	if (bridge.name === NAME && bridge.channels.length === 0) {
		await ari.bridges.destroy({ bridgeId: bridge.id });
	}
}));

await ari.start(NAME);
