// Hands off each caller that enters the application.
//
// node examples/call_transfer.mjs <mode> <destination>
// or set TRANSFER_MODE and TRANSFER_DESTINATION.
//
//   redirect  move the channel to an endpoint of the same technology,
//             for example PJSIP/200
//   refer     send the caller's phone an out of call SIP REFER. TRANSFER_TO is
//             that phone (pjsip:100), the destination is who it should call
//             (pjsip:200), and TRANSFER_FROM is the identity sending it
//   dialplan  continue in the dialplan at the destination extension, in
//             TRANSFER_CONTEXT (default from-internal)
//
// exten => 7000,1,Stasis(transfer-example)

import { setTimeout as sleep } from 'node:timers/promises';
import { connect, safe } from './shared.mjs';

const APP = 'transfer-example';
const {
	TRANSFER_CONTEXT: context = 'from-internal',
	TRANSFER_TO: to,
	TRANSFER_FROM: from
} = process.env;
const mode = process.argv[2] ?? process.env.TRANSFER_MODE;
const destination = process.argv[3] ?? process.env.TRANSFER_DESTINATION;

const ari = await connect();

const transfers = {
	redirect: async (channel) => {
		const left = new Promise((resolve) => {
			channel.once('StasisEnd', () => resolve(true));
		});
		await channel.redirect({ endpoint: destination });
		// success only means the request was accepted, not that it worked
		if (!await Promise.race([left, sleep(10000, false, { ref: false })])) {
			throw new Error('the channel was not redirected');
		}
	},
	dialplan: (channel) =>
		channel.continueInDialplan({ context, extension: destination }),
	refer: async (channel) => {
		await ari.endpoints.refer({ to, from, refer_to: destination });
		// the phone places a new call, so this one is finished
		await channel.hangup();
	}
};

if (!Object.hasOwn(transfers, mode) || !destination ||
		(mode === 'refer' && !(to && from))) {
	console.error('Usage: node call_transfer.mjs ' +
		'redirect|refer|dialplan <destination>');
	process.exit(1);
}

// apologise and hang up, ignoring a caller who already left
async function fail(channel) {
	try {
		const playback = ari.Playback();
		const finished = new Promise((resolve) => {
			playback.once('PlaybackFinished', resolve);
			channel.once('StasisEnd', resolve);
		});
		await channel.play({ media: 'sound:an-error-has-occurred' }, playback);
		await finished;
		await channel.hangup();
	} catch (err) {
		console.error(err.message);
	}
}

ari.on('StasisStart', safe(async (event, channel) => {
	channel.once('StasisEnd', () => {
		console.log(`Channel ${channel.id} left the application`);
	});

	try {
		if (mode !== 'dialplan') {
			await channel.answer();
		}
		await transfers[mode](channel);
	} catch (err) {
		console.error(`Transfer of ${channel.id} failed: ${err.message}`);
		await fail(channel);
	}
}));

await ari.start(APP);
