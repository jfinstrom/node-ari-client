// Greets the caller and reads back each digit they press. * plays monkeys,
// # says goodbye and hangs up.
//
// exten => 7000,1,Stasis(example)

import { connect, safe } from './shared.mjs';

const ari = await connect();

// resolves once the sound has finished
async function play(channel, media) {
	const playback = ari.Playback();
	const finished = new Promise((resolve) => {
		playback.once('PlaybackFinished', resolve);
	});
	await channel.play({ media }, playback);
	await finished;
}

ari.on('StasisStart', safe(async (event, channel) => {
	channel.on('ChannelDtmfReceived', safe(async ({ digit }) => {
		if (digit === '#') {
			await play(channel, 'sound:vm-goodbye');
			await channel.hangup();
		} else {
			await play(channel,
				digit === '*' ? 'sound:tt-monkeys' : `sound:digits/${digit}`);
		}
	}));
	channel.once('StasisEnd', () => {
		channel.removeAllListeners('ChannelDtmfReceived');
	});

	await channel.answer();
	await play(channel, 'sound:hello-world');
}));

await ari.start('example');
