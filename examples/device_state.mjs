// Shows on a device state whether a bridge is in use. Subscribe a phone's BLF
// key to it:
//
// exten => 7000,1,Stasis(device-state-example)
// exten => 7001,hint,Stasis:device-state-example

import { connect, safe } from './shared.mjs';

const NAME = 'device-state-example';
const deviceName = `Stasis:${NAME}`;
const ari = await connect();

const bridge = ari.Bridge();
await bridge.create({ type: 'mixing' });

const setState = (deviceState) =>
	ari.deviceStates.update({ deviceName, deviceState });

// event.bridge is always present, unlike the second argument's shape
const update = safe(async (event) => {
	if (event.bridge.id === bridge.id) {
		await setState(event.bridge.channels.length ? 'BUSY' : 'NOT_INUSE');
	}
});

await setState('NOT_INUSE');
ari.on('ChannelEnteredBridge', update);
ari.on('ChannelLeftBridge', update);

ari.on('StasisStart', safe(async (event, channel) => {
	await channel.answer();
	await bridge.addChannel({ channel: channel.id });
}));

await ari.start(NAME);
