// Calls ORIGINATE_ENDPOINT for each caller and bridges the two.
//
// exten => 7000,1,Stasis(originate-example)

import { connect, safe } from './shared.mjs';

const APP = 'originate-example';
const ENDPOINT = process.env.ORIGINATE_ENDPOINT ?? 'PJSIP/sipphone';
const ari = await connect();

// the other leg may already be gone
const hangup = (channel) => channel.hangup().catch(() => {});

async function dial(incoming) {
	const outgoing = ari.Channel();
	const bridge = ari.Bridge();
	let bridged = false;

	incoming.once('StasisEnd', () => hangup(outgoing));
	outgoing.once('ChannelDestroyed', () => hangup(incoming));
	outgoing.once('StasisEnd', safe(async () => {
		if (bridged) {
			await bridge.destroy();
		}
	}));
	outgoing.once('StasisStart', safe(async () => {
		await outgoing.answer();
		await bridge.create({ type: 'mixing' });
		bridged = true;
		await bridge.addChannel({ channel: [incoming.id, outgoing.id] });
	}));

	await incoming.play({ media: 'sound:vm-dialout' }, ari.Playback());
	await outgoing.originate({ endpoint: ENDPOINT, app: APP, appArgs: 'dialed' });
}

ari.on('StasisStart', safe(async (event, incoming) => {
	// the outgoing leg enters the same application
	if (event.args[0] === 'dialed') {
		return;
	}
	await incoming.answer();
	await dial(incoming);
}));

await ari.start(APP);
