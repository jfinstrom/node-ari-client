// Controls a playback with DTMF: 5 pause, 8 resume, 4 back, 6 forward,
// 2 restart, # stop and hang up.
//
// exten => 7000,1,Stasis(playback-example)

import { connect, safe } from './shared.mjs';

const OPERATIONS = {
	5: 'pause',
	8: 'unpause',
	4: 'reverse',
	6: 'forward',
	2: 'restart'
};
const ari = await connect();

ari.on('StasisStart', safe(async (event, channel) => {
	const playback = ari.Playback();

	channel.on('ChannelDtmfReceived', safe(async ({ digit }) => {
		if (digit === '#') {
			await playback.stop();
			await channel.hangup();
		} else if (Object.hasOwn(OPERATIONS, digit)) {
			await playback.control({ operation: OPERATIONS[digit] });
		}
	}));
	channel.once('StasisEnd', () => {
		channel.removeAllListeners('ChannelDtmfReceived');
	});

	await channel.answer();
	await channel.play({ media: 'sound:demo-congrats' }, playback);
}));

await ari.start('playback-example');
