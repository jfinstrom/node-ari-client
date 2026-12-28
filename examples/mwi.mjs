// A one mailbox voicemail that drives a message waiting indicator. Press 5 to
// leave a message, 6 to hear and delete the oldest one.
//
// Updating the indicator needs res_ari_mailboxes, which cannot be loaded next
// to app_voicemail (as on FreePBX). Recording and playback work without it.
//
// exten => 7000,1,Stasis(mwi-example)

import { randomUUID } from 'node:crypto';
import { connect, safe } from './shared.mjs';

const PREFIX = 'mwi-example-';
const ari = await connect();
const mailbox = ari.Mailbox('mwi-example');

// only this application's recordings, so nothing else gets played or deleted
async function messages() {
	const recordings = await ari.recordings.listStored();
	return recordings.filter(({ name }) => name.startsWith(PREFIX));
}

async function updateIndicator() {
	const { length } = await messages();
	try {
		await mailbox.update({ oldMessages: 0, newMessages: length });
	} catch (err) {
		console.error(`Mailbox not updated: ${err.message}`);
	}
}

async function play(channel, media) {
	const playback = ari.Playback();
	const finished = new Promise((resolve) => {
		playback.once('PlaybackFinished', resolve);
	});
	await channel.play({ media }, playback);
	await finished;
}

async function record(channel) {
	// timestamps keep the names in the order they were recorded
	const recording = ari.LiveRecording(`${PREFIX}${Date.now()}-${randomUUID()}`);
	const finished = new Promise((resolve) => {
		recording.once('RecordingFinished', resolve);
	});
	await channel.record(
		{ format: 'wav', maxSilenceSeconds: 2, beep: true }, recording);
	await finished;
	await updateIndicator();
	await play(channel, 'sound:vm-msgsaved');
	await channel.hangup();
}

async function playOldest(channel) {
	const [oldest] = (await messages())
		.sort((a, b) => a.name.localeCompare(b.name));
	if (!oldest) {
		await play(channel, 'sound:vm-nomore');
		return;
	}
	await play(channel, `recording:${oldest.name}`);
	await oldest.deleteStored();
	await updateIndicator();
}

ari.on('StasisStart', safe(async (event, channel) => {
	let busy = false;

	channel.on('ChannelDtmfReceived', safe(async ({ digit }) => {
		const action = { 5: record, 6: playOldest }[digit];
		if (!action || busy) {
			return;
		}
		busy = true;
		try {
			await action(channel);
		} finally {
			busy = false;
		}
	}));
	channel.once('StasisEnd', () => {
		channel.removeAllListeners('ChannelDtmfReceived');
	});

	await channel.answer();
	await play(channel, 'sound:vm-leavemsg');
}));

await ari.start('mwi-example');
