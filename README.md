# node-ari-client

Node.js client for the Asterisk REST Interface (ARI). This is a maintained fork
of [asterisk/node-ari-client](https://github.com/asterisk/node-ari-client).

The client reads the API definitions served by your Asterisk instance, so the
available operations always match your Asterisk version.

Requires Node.js 22 or later. See [CHANGELOG.md](CHANGELOG.md) before upgrading
from 2.x.

## Installation

```bash
npm install @jfinstrom/ari-client
```

To replace the original `ari-client` without changing any imports, install it
under the old name:

```bash
npm install ari-client@npm:@jfinstrom/ari-client
```

## Quick start

Save this as `app.mjs`, and send a channel to `Stasis(hello)` from your
dialplan:

```js
import client from '@jfinstrom/ari-client';

const { ARI_URL, ARI_USER, ARI_PASSWORD } = process.env;
const ari = await client.connect(ARI_URL, ARI_USER, ARI_PASSWORD);

ari.on('StasisStart', async (event, channel) => {
  try {
    await channel.answer();
    await channel.play({ media: 'sound:hello-world' }, ari.Playback());
  } catch (err) {
    console.error(`Call ${channel.id} failed:`, err.message);
  }
});

await ari.start('hello');
```

CommonJS works too:

```js
const client = require('@jfinstrom/ari-client');
```

## Security and connection notes

- Keep credentials out of source code. Read them from the environment or a
  secret store.
- Use `https` outside of a trusted network. Credentials are sent with HTTP
  Basic authentication.
- All requests go to the URL you pass to `connect`. The `basePath` advertised
  by Asterisk is ignored, and redirects are not followed.
- A reverse proxy must forward the `Authorization` header, including on the
  websocket upgrade.
- To use an HTTP proxy, start Node with `NODE_USE_ENV_PROXY=1`.
- Ports blocked by `fetch` (for example 5060) cannot be used for ARI.

## Usage

### Operations

Resources are properties of the client, such as `ari.bridges` and
`ari.channels`. Every operation returns a promise.

```js
const bridges = await ari.bridges.list();
const bridge = await ari.bridges.get({ bridgeId: 'my-bridge' });
```

Resources returned by ARI carry the same operations, with their own id already
filled in:

```js
await bridge.addChannel({ channel: channel.id });

// the same as
await ari.bridges.addChannel({ bridgeId: bridge.id, channel: channel.id });
```

### Creating resources

`ari.Bridge()`, `ari.Channel()`, `ari.Playback()`, and `ari.LiveRecording()`
return an instance with a generated id, before anything exists in Asterisk.
That lets you add event listeners first, so no event is missed.

```js
const channel = ari.Channel();

channel.on('StasisStart', (event, channel) => {});
channel.on('ChannelDtmfReceived', (event, channel) => {});

await channel.originate({ endpoint: 'PJSIP/1000', app: 'hello' });
```

Some operations take the new instance as a second argument:

```js
const playback = ari.Playback();
await channel.play({ media: 'sound:hello-world' }, playback);
```

To wait for something to finish, subscribe before you start it:

```js
const playback = ari.Playback();
const finished = new Promise((resolve) => {
  playback.once('PlaybackFinished', resolve);
});

await channel.play({ media: 'sound:hello-world' }, playback);
await finished;
```

### Errors

A rejected operation carries the response from Asterisk in `err.message`.

```js
try {
  await ari.channels.get({ channelId: 'gone' });
} catch (err) {
  console.error(err.message); // {"message":"Channel not found"}
}
```

`connect` rejects when the API cannot be loaded. `err.name` is
`HostIsNotReachable` when the server cannot be reached.

Node does not wait for event listeners, so an error thrown from an `async`
listener ends the process. Use `try`/`catch` inside every `async` listener.

### Events

Listen on the client for every event of a type, or on an instance for the events
of that resource only.

```js
ari.on('StasisEnd', (event, channel) => {});

const channel = ari.Channel();
channel.on('StasisEnd', (event, channel) => {});
```

The second argument is the resource the event is about. When an event carries
more than one resource, it is an object keyed by property name, such as
`{ bridge, channel }`. When only one of them is present, it is that resource.

Remove listeners you no longer need, so they can be garbage collected:

```js
const onDtmf = (event, channel) => {};

channel.on('ChannelDtmfReceived', onDtmf);
channel.removeListener('ChannelDtmfReceived', onDtmf);
channel.removeAllListeners('ChannelDtmfReceived');
```

### Websocket connection

`ari.start(apps, subscribeAll)` opens the event websocket. `apps` is a name or
an array of names. The client reconnects with exponential backoff, up to 10
attempts in a row. `ari.stop()` closes the connection, and `ari.ping()` checks
it.

```js
ari.on('WebSocketConnected', () => {});
ari.on('WebSocketReconnecting', (err) => {});
ari.on('WebSocketMaxRetries', (err) => {});
ari.on('WebSocketMessageError', (err) => {});
ari.on('pong', () => {});

await ari.start(['hello', 'goodbye']);
ari.ping();
ari.stop();
```

A message that is not a JSON object is dropped and reported through
`WebSocketMessageError`. Events of type `error` are only delivered to `*`
listeners.

### Callbacks

Every method also accepts a Node style callback as its last argument, so code
written for 2.x keeps working. Prefer `await` in new code. The returned promises
are [Bluebird](http://bluebirdjs.com) promises.

```js
ari.bridges.list((err, bridges) => {});
```

## Reference

Generated from the upstream Asterisk api-docs. Your Asterisk version may not
offer all of these.

<!-- reference:start -->

### Operations

#### applications

##### applications.list

List all applications.

```js
const applications = await ari.applications.list();
```

##### applications.get

Get details of an application.

```js
const application = await ari.applications.get({ applicationName });
```

- `applicationName` (string, required): Application's name

##### applications.subscribe

Subscribe an application to a event source.

```js
const application = await ari.applications.subscribe({ applicationName, eventSource });
```

- `applicationName` (string, required): Application's name
- `eventSource` (string, required): URI for event source (channel:{channelId}, bridge:{bridgeId}, endpoint:{tech}[/{resource}], deviceState:{deviceName}

##### applications.unsubscribe

Unsubscribe an application from an event source.

```js
const application = await ari.applications.unsubscribe({ applicationName, eventSource });
```

- `applicationName` (string, required): Application's name
- `eventSource` (string, required): URI for event source (channel:{channelId}, bridge:{bridgeId}, endpoint:{tech}[/{resource}], deviceState:{deviceName}

##### applications.filter

Filter application events types.

```js
const application = await ari.applications.filter({ applicationName });
```

- `applicationName` (string, required): Application's name
- `filter` (object): Specify which event types to allow/disallow

#### asterisk

##### asterisk.getObject

Retrieve a dynamic configuration object.

```js
const configTuples = await ari.asterisk.getObject({ configClass, objectType, id });
```

- `configClass` (string, required): The configuration class containing dynamic configuration objects.
- `objectType` (string, required): The type of configuration object to retrieve.
- `id` (string, required): The unique identifier of the object to retrieve.

##### asterisk.updateObject

Create or update a dynamic configuration object.

```js
const configTuples = await ari.asterisk.updateObject({ configClass, objectType, id });
```

- `configClass` (string, required): The configuration class containing dynamic configuration objects.
- `objectType` (string, required): The type of configuration object to create or update.
- `id` (string, required): The unique identifier of the object to create or update.
- `fields` (containers): The body object should have a value that is a list of ConfigTuples, which provide the fields to update. Ex. [ { "attribute": "directmedia", "value": "false" } ]

##### asterisk.deleteObject

Delete a dynamic configuration object.

```js
await ari.asterisk.deleteObject({ configClass, objectType, id });
```

- `configClass` (string, required): The configuration class containing dynamic configuration objects.
- `objectType` (string, required): The type of configuration object to delete.
- `id` (string, required): The unique identifier of the object to delete.

##### asterisk.getInfo

Gets Asterisk system information.

```js
const asteriskInfo = await ari.asterisk.getInfo();
```

- `only` (string): Filter information returned

##### asterisk.ping

Response pong message.

```js
const asteriskPing = await ari.asterisk.ping();
```

##### asterisk.listModules

List Asterisk modules.

```js
const modules = await ari.asterisk.listModules();
```

##### asterisk.getModule

Get Asterisk module information.

```js
const module = await ari.asterisk.getModule({ moduleName });
```

- `moduleName` (string, required): Module's name

##### asterisk.loadModule

Load an Asterisk module.

```js
await ari.asterisk.loadModule({ moduleName });
```

- `moduleName` (string, required): Module's name

##### asterisk.unloadModule

Unload an Asterisk module.

```js
await ari.asterisk.unloadModule({ moduleName });
```

- `moduleName` (string, required): Module's name

##### asterisk.reloadModule

Reload an Asterisk module.

```js
await ari.asterisk.reloadModule({ moduleName });
```

- `moduleName` (string, required): Module's name

##### asterisk.listLogChannels

Gets Asterisk log channel information.

```js
const logChannels = await ari.asterisk.listLogChannels();
```

##### asterisk.addLog

Adds a log channel.

```js
await ari.asterisk.addLog({ logChannelName, configuration });
```

- `logChannelName` (string, required): The log channel to add
- `configuration` (string, required): levels of the log channel

##### asterisk.deleteLog

Deletes a log channel.

```js
await ari.asterisk.deleteLog({ logChannelName });
```

- `logChannelName` (string, required): Log channels name

##### asterisk.rotateLog

Rotates a log channel.

```js
await ari.asterisk.rotateLog({ logChannelName });
```

- `logChannelName` (string, required): Log channel's name

##### asterisk.getGlobalVar

Get the value of a global variable.

```js
const variable = await ari.asterisk.getGlobalVar({ variable });
```

- `variable` (string, required): The variable to get

##### asterisk.setGlobalVar

Set the value of a global variable.

```js
await ari.asterisk.setGlobalVar({ variable });
```

- `variable` (string, required): The variable to set
- `value` (string): The value to set the variable to

#### bridges

##### bridges.list

List all active bridges in Asterisk.

```js
const bridges = await ari.bridges.list();
```

##### bridges.create

Create a new bridge.

```js
const bridge = await ari.bridges.create();
```

- `type` (string): Comma separated list of bridge type attributes (mixing, holding, dtmf_events, proxy_media, video_sfu, video_single, sdp_label).
- `bridgeId` (string): Unique ID to give to the bridge being created.
- `name` (string): Name to give to the bridge being created.
- `variables` (containers): The "variables" key in the body object holds variable key/value pairs to set on the bridge on creation. Each variable is an object containing "value" (string) and optional "report_events" (boolean) to include updates for that variable in bridge events (defaults to false). Ex. { "name": "SupportBridge", "variables": { "Bridge_State": { "value": "WaitingForAgent", "report_events": true } } }

##### bridges.createWithId

Create a new bridge.

```js
const bridge = await ari.bridges.createWithId({ bridgeId });
```

- `type` (string): Comma separated list of bridge type attributes (mixing, holding, dtmf_events, proxy_media, video_sfu, video_single, sdp_label) to set.
- `bridgeId` (string, required): Unique ID to give to the bridge being created.
- `name` (string): Set the name of the bridge.
- `variables` (containers): The "variables" key in the body object holds variable key/value pairs to set on the bridge on creation. Each variable is an object containing "value" (string) and optional "report_events" (boolean) to include updates for that variable in bridge events (defaults to false). Ex. { "name": "SupportBridge", "variables": { "Bridge_State": { "value": "WaitingForAgent", "report_events": true } } }

##### bridges.get

Get bridge details.

```js
const bridge = await ari.bridges.get({ bridgeId });
```

- `bridgeId` (string, required): Bridge's id

##### bridges.destroy

Shut down a bridge.

```js
await ari.bridges.destroy({ bridgeId });
```

- `bridgeId` (string, required): Bridge's id

##### bridges.getBridgeVar

Get the value of a bridge variable or function.

```js
const variable = await ari.bridges.getBridgeVar({ bridgeId, variable });
```

- `bridgeId` (string, required): Bridge's id
- `variable` (string, required): The bridge variable or function to get

##### bridges.setBridgeVar

Set the value of a bridge variable or function.

```js
await ari.bridges.setBridgeVar({ bridgeId, variable });
```

- `bridgeId` (string, required): Bridge's id
- `variable` (string, required): The bridge variable or function to set
- `value` (string): The value to set the variable to
- `report_events` (boolean): Whether this variable should be included in bridge events. Defaults to false.

##### bridges.getBridgeVars

Get the value of multiple bridge variables or functions.

```js
const variables = await ari.bridges.getBridgeVars({ bridgeId, variables });
```

- `bridgeId` (string, required): Bridge's id
- `variables` (string, required): The bridge variables or functions to get

##### bridges.setBridgeVars

Set the values of multiple bridge variables or functions.

```js
await ari.bridges.setBridgeVars({ bridgeId, variables });
```

- `bridgeId` (string, required): Bridge's id
- `variables` (containers, required): The "variables" key in the body object holds variable key/value pairs to set on the bridge. Each variable value may be either a string or an object containing "value" (string) and optional "report_events" (boolean) to include updates for that variable in bridge events (defaults to false). Ex. { "variables": { "Bridge_State": "WaitingForAgent", "Support_Level": { "value": "Premium", "report_events": true } } }

##### bridges.addChannel

Add a channel to a bridge.

```js
await ari.bridges.addChannel({ bridgeId, channel });
```

- `bridgeId` (string, required): Bridge's id
- `channel` (string, required): Ids of channels to add to bridge
- `role` (string): Channel's role in the bridge
- `absorbDTMF` (boolean): Absorb DTMF coming from this channel, preventing it to pass through to the bridge
- `mute` (boolean): Mute audio from this channel, preventing it to pass through to the bridge
- `inhibitConnectedLineUpdates` (boolean): Do not present the identity of the newly connected channel to other bridge members

##### bridges.removeChannel

Remove a channel from a bridge.

```js
await ari.bridges.removeChannel({ bridgeId, channel });
```

- `bridgeId` (string, required): Bridge's id
- `channel` (string, required): Ids of channels to remove from bridge

##### bridges.setVideoSource

Set a channel as the video source in a multi-party mixing bridge. This operation has no effect on bridges with two or fewer participants.

```js
await ari.bridges.setVideoSource({ bridgeId, channelId });
```

- `bridgeId` (string, required): Bridge's id
- `channelId` (string, required): Channel's id

##### bridges.clearVideoSource

Removes any explicit video source in a multi-party mixing bridge. This operation has no effect on bridges with two or fewer participants. When no explicit video source is set, talk detection will be used to determine the active video stream.

```js
await ari.bridges.clearVideoSource({ bridgeId });
```

- `bridgeId` (string, required): Bridge's id

##### bridges.startMoh

Play music on hold to a bridge or change the MOH class that is playing.

```js
await ari.bridges.startMoh({ bridgeId });
```

- `bridgeId` (string, required): Bridge's id
- `mohClass` (string): Channel's id

##### bridges.stopMoh

Stop playing music on hold to a bridge.

```js
await ari.bridges.stopMoh({ bridgeId });
```

- `bridgeId` (string, required): Bridge's id

##### bridges.play

Start playback of media on a bridge.

```js
const playback = await ari.bridges.play({ bridgeId, media });
```

- `bridgeId` (string, required): Bridge's id
- `media` (string, required): Media URIs to play.
- `announcer_format` (string): Format of the 'Anouncer' channel attached to the bridge. Defaults to the format of the channel in the bridge with the highest sampe rate.
- `lang` (string): For sounds, selects language for sound.
- `offsetms` (int): Number of milliseconds to skip before playing. Only applies to the first URI if multiple media URIs are specified.
- `skipms` (int): Number of milliseconds to skip for forward/reverse operations.
- `playbackId` (string): Playback Id.

##### bridges.playWithId

Start playback of media on a bridge.

```js
const playback = await ari.bridges.playWithId({ bridgeId, playbackId, media });
```

- `bridgeId` (string, required): Bridge's id
- `playbackId` (string, required): Playback ID.
- `media` (string, required): Media URIs to play.
- `announcer_format` (string): Format of the 'Anouncer' channel attached to the bridge. Defaults to the format of the channel in the bridge with the highest sampe rate.
- `lang` (string): For sounds, selects language for sound.
- `offsetms` (int): Number of milliseconds to skip before playing. Only applies to the first URI if multiple media URIs are specified.
- `skipms` (int): Number of milliseconds to skip for forward/reverse operations.

##### bridges.record

Start a recording.

```js
const liveRecording = await ari.bridges.record({ bridgeId, name, format });
```

- `bridgeId` (string, required): Bridge's id
- `name` (string, required): Recording's filename
- `format` (string, required): Format to encode audio in
- `recorder_format` (string): Format of the 'Recorder' channel attached to the bridge. Defaults to the same format as the 'format' parameter.
- `maxDurationSeconds` (int): Maximum duration of the recording, in seconds. 0 for no limit.
- `maxSilenceSeconds` (int): Maximum duration of silence, in seconds. 0 for no limit.
- `ifExists` (string): Action to take if a recording with the same name already exists.
- `beep` (boolean): Play beep when recording begins
- `terminateOn` (string): DTMF input to terminate recording.

#### channels

##### channels.list

List all active channels in Asterisk.

```js
const channels = await ari.channels.list();
```

##### channels.originate

Create a new channel (originate).

```js
const channel = await ari.channels.originate({ endpoint });
```

- `endpoint` (string, required): Endpoint to call.
- `extension` (string): The extension to dial after the endpoint answers. Mutually exclusive with 'app'.
- `context` (string): The context to dial after the endpoint answers. If omitted, uses 'default'. Mutually exclusive with 'app'.
- `priority` (long): The priority to dial after the endpoint answers. If omitted, uses 1. Mutually exclusive with 'app'.
- `label` (string): The label to dial after the endpoint answers. Will supersede 'priority' if provided. Mutually exclusive with 'app'.
- `app` (string): The application that is subscribed to the originated channel. When the channel is answered, it will be passed to this Stasis application. Mutually exclusive with 'context', 'extension', 'priority', and 'label'.
- `appArgs` (string): The application arguments to pass to the Stasis application provided by 'app'. Mutually exclusive with 'context', 'extension', 'priority', and 'label'.
- `callerId` (string): CallerID to use when dialing the endpoint or extension.
- `timeout` (int): Timeout (in seconds) before giving up dialing, or -1 for no timeout.
- `variables` (containers): The "variables" key in the body object holds variable key/value pairs to set on the channel on creation. Each variable value may be either a string or an object containing "value" (string) and optional "report_events" (boolean) to include updates for that variable in channel events (defaults to false). Other keys in the body object are interpreted as query parameters. Ex. { "endpoint": "SIP/Alice", "variables": { "CALLERID(name)": "Alice", "Call_State": { "value": "WaitingForAgent", "report_events": true } } }
- `channelId` (string): The unique id to assign the channel on creation.
- `otherChannelId` (string): The unique id to assign the second channel when using local channels.
- `originator` (string): The unique id of the channel which is originating this one.
- `formats` (string): The format name capability list to use if originator is not specified. Ex. "ulaw,slin16". Format names can be found with "core show codecs".

##### channels.create

Create channel.

```js
const channel = await ari.channels.create({ endpoint, app });
```

- `endpoint` (string, required): Endpoint for channel communication
- `app` (string, required): Stasis Application to place channel into
- `appArgs` (string): The application arguments to pass to the Stasis application provided by 'app'. Mutually exclusive with 'context', 'extension', 'priority', and 'label'.
- `channelId` (string): The unique id to assign the channel on creation.
- `otherChannelId` (string): The unique id to assign the second channel when using local channels.
- `originator` (string): Unique ID of the calling channel
- `formats` (string): The format name capability list to use if originator is not specified. Ex. "ulaw,slin16". Format names can be found with "core show codecs".
- `variables` (containers): The "variables" key in the body object holds variable key/value pairs to set on the channel on creation. Each variable value may be either a string or an object containing "value" (string) and optional "report_events" (boolean) to include updates for that variable in channel events (defaults to false). Other keys in the body object are interpreted as query parameters. Ex. { "endpoint": "SIP/Alice", "variables": { "CALLERID(name)": "Alice", "Call_State": { "value": "WaitingForAgent", "report_events": true } } }

##### channels.get

Channel details.

```js
const channel = await ari.channels.get({ channelId });
```

- `channelId` (string, required): Channel's id

##### channels.originateWithId

Create a new channel (originate with id).

```js
const channel = await ari.channels.originateWithId({ channelId, endpoint });
```

- `channelId` (string, required): The unique id to assign the channel on creation.
- `endpoint` (string, required): Endpoint to call.
- `extension` (string): The extension to dial after the endpoint answers. Mutually exclusive with 'app'.
- `context` (string): The context to dial after the endpoint answers. If omitted, uses 'default'. Mutually exclusive with 'app'.
- `priority` (long): The priority to dial after the endpoint answers. If omitted, uses 1. Mutually exclusive with 'app'.
- `label` (string): The label to dial after the endpoint answers. Will supersede 'priority' if provided. Mutually exclusive with 'app'.
- `app` (string): The application that is subscribed to the originated channel. When the channel is answered, it will be passed to this Stasis application. Mutually exclusive with 'context', 'extension', 'priority', and 'label'.
- `appArgs` (string): The application arguments to pass to the Stasis application provided by 'app'. Mutually exclusive with 'context', 'extension', 'priority', and 'label'.
- `callerId` (string): CallerID to use when dialing the endpoint or extension.
- `timeout` (int): Timeout (in seconds) before giving up dialing, or -1 for no timeout.
- `variables` (containers): The "variables" key in the body object holds variable key/value pairs to set on the channel on creation. Each variable value may be either a string or an object containing "value" (string) and optional "report_events" (boolean) to include updates for that variable in channel events (defaults to false). Other keys in the body object are interpreted as query parameters. Ex. { "endpoint": "SIP/Alice", "variables": { "CALLERID(name)": "Alice", "Call_State": { "value": "WaitingForAgent", "report_events": true } } }
- `otherChannelId` (string): The unique id to assign the second channel when using local channels.
- `originator` (string): The unique id of the channel which is originating this one.
- `formats` (string): The format name capability list to use if originator is not specified. Ex. "ulaw,slin16". Format names can be found with "core show codecs".

##### channels.hangup

Delete (i.e. hangup) a channel.

```js
await ari.channels.hangup({ channelId });
```

- `channelId` (string, required): Channel's id
- `reason_code` (string): The reason code for hanging up the channel for detail use. Mutually exclusive with 'reason'. See detail hangup codes at here. https://docs.asterisk.org/Configuration/Miscellaneous/Hangup-Cause-Mappings/
- `reason` (string): Reason for hanging up the channel for simple use. Mutually exclusive with 'reason_code'.

##### channels.continueInDialplan

Exit application; continue execution in the dialplan.

```js
await ari.channels.continueInDialplan({ channelId });
```

- `channelId` (string, required): Channel's id
- `context` (string): The context to continue to.
- `extension` (string): The extension to continue to.
- `priority` (int): The priority to continue to.
- `label` (string): The label to continue to - will supersede 'priority' if both are provided.

##### channels.move

Move the channel from one Stasis application to another.

```js
await ari.channels.move({ channelId, app });
```

- `channelId` (string, required): Channel's id
- `app` (string, required): The channel will be passed to this Stasis application.
- `appArgs` (string): The application arguments to pass to the Stasis application provided by 'app'.

##### channels.redirect

Redirect the channel to a different location.

```js
await ari.channels.redirect({ channelId, endpoint });
```

- `channelId` (string, required): Channel's id
- `endpoint` (string, required): The endpoint to redirect the channel to

##### channels.answer

Answer a channel.

```js
await ari.channels.answer({ channelId });
```

- `channelId` (string, required): Channel's id

##### channels.ring

Indicate ringing to a channel.

```js
await ari.channels.ring({ channelId });
```

- `channelId` (string, required): Channel's id

##### channels.ringStop

Stop ringing indication on a channel if locally generated.

```js
await ari.channels.ringStop({ channelId });
```

- `channelId` (string, required): Channel's id

##### channels.progress

Indicate progress on a channel.

```js
await ari.channels.progress({ channelId });
```

- `channelId` (string, required): Channel's id

##### channels.sendDTMF

Send provided DTMF to a given channel.

```js
await ari.channels.sendDTMF({ channelId });
```

- `channelId` (string, required): Channel's id
- `dtmf` (string): DTMF To send.
- `before` (int): Amount of time to wait before DTMF digits (specified in milliseconds) start.
- `between` (int): Amount of time in between DTMF digits (specified in milliseconds).
- `duration` (int): Length of each DTMF digit (specified in milliseconds).
- `after` (int): Amount of time to wait after DTMF digits (specified in milliseconds) end.

##### channels.mute

Mute a channel.

```js
await ari.channels.mute({ channelId });
```

- `channelId` (string, required): Channel's id
- `direction` (string): Direction in which to mute audio

##### channels.unmute

Unmute a channel.

```js
await ari.channels.unmute({ channelId });
```

- `channelId` (string, required): Channel's id
- `direction` (string): Direction in which to unmute audio

##### channels.hold

Hold a channel.

```js
await ari.channels.hold({ channelId });
```

- `channelId` (string, required): Channel's id

##### channels.unhold

Remove a channel from hold.

```js
await ari.channels.unhold({ channelId });
```

- `channelId` (string, required): Channel's id

##### channels.startMoh

Play music on hold to a channel.

```js
await ari.channels.startMoh({ channelId });
```

- `channelId` (string, required): Channel's id
- `mohClass` (string): Music on hold class to use

##### channels.stopMoh

Stop playing music on hold to a channel.

```js
await ari.channels.stopMoh({ channelId });
```

- `channelId` (string, required): Channel's id

##### channels.startSilence

Play silence to a channel.

```js
await ari.channels.startSilence({ channelId });
```

- `channelId` (string, required): Channel's id

##### channels.stopSilence

Stop playing silence to a channel.

```js
await ari.channels.stopSilence({ channelId });
```

- `channelId` (string, required): Channel's id

##### channels.play

Start playback of media.

```js
const playback = await ari.channels.play({ channelId, media });
```

- `channelId` (string, required): Channel's id
- `media` (string, required): Media URIs to play.
- `lang` (string): For sounds, selects language for sound.
- `offsetms` (int): Number of milliseconds to skip before playing. Only applies to the first URI if multiple media URIs are specified.
- `skipms` (int): Number of milliseconds to skip for forward/reverse operations.
- `playbackId` (string): Playback ID.

##### channels.playWithId

Start playback of media and specify the playbackId.

```js
const playback = await ari.channels.playWithId({ channelId, playbackId, media });
```

- `channelId` (string, required): Channel's id
- `playbackId` (string, required): Playback ID.
- `media` (string, required): Media URIs to play.
- `lang` (string): For sounds, selects language for sound.
- `offsetms` (int): Number of milliseconds to skip before playing. Only applies to the first URI if multiple media URIs are specified.
- `skipms` (int): Number of milliseconds to skip for forward/reverse operations.

##### channels.record

Start a recording.

```js
const liveRecording = await ari.channels.record({ channelId, name, format });
```

- `channelId` (string, required): Channel's id
- `name` (string, required): Recording's filename
- `format` (string, required): Format to encode audio in
- `maxDurationSeconds` (int): Maximum duration of the recording, in seconds. 0 for no limit
- `maxSilenceSeconds` (int): Maximum duration of silence, in seconds. 0 for no limit
- `ifExists` (string): Action to take if a recording with the same name already exists.
- `beep` (boolean): Play beep when recording begins
- `terminateOn` (string): DTMF input to terminate recording

##### channels.getChannelVar

Get the value of a channel variable or function.

```js
const variable = await ari.channels.getChannelVar({ channelId, variable });
```

- `channelId` (string, required): Channel's id
- `variable` (string, required): The channel variable or function to get

##### channels.setChannelVar

Set the value of a channel variable or function.

```js
await ari.channels.setChannelVar({ channelId, variable });
```

- `channelId` (string, required): Channel's id
- `variable` (string, required): The channel variable or function to set
- `value` (string): The value to set the variable to
- `report_events` (boolean): Whether this variable should be included in channel events. Defaults to false.

##### channels.getChannelVars

Get the value of multiple channel variables or functions.

```js
const variables = await ari.channels.getChannelVars({ channelId, variables });
```

- `channelId` (string, required): Channel's id
- `variables` (string, required): The channel variables or functions to get

##### channels.setChannelVars

Set the values of multiple channel variables or functions.

```js
await ari.channels.setChannelVars({ channelId, variables });
```

- `channelId` (string, required): Channel's id
- `variables` (containers, required): The "variables" key in the body object holds variable key/value pairs to set on the channel. Each variable value may be either a string or an object containing "value" (string) and optional "report_events" (boolean) to include updates for that variable in channel events (defaults to false). Ex. { "variables": { "CALLERID(name)": "Alice", "Call_State": { "value": "WaitingForAgent", "report_events": true } } }

##### channels.snoopChannel

Start snooping.

```js
const channel = await ari.channels.snoopChannel({ channelId, app });
```

- `channelId` (string, required): Channel's id
- `spy` (string): Direction of audio to spy on
- `whisper` (string): Direction of audio to whisper into
- `app` (string, required): Application the snooping channel is placed into
- `appArgs` (string): The application arguments to pass to the Stasis application
- `snoopId` (string): Unique ID to assign to snooping channel

##### channels.snoopChannelWithId

Start snooping.

```js
const channel = await ari.channels.snoopChannelWithId({ channelId, snoopId, app });
```

- `channelId` (string, required): Channel's id
- `snoopId` (string, required): Unique ID to assign to snooping channel
- `spy` (string): Direction of audio to spy on
- `whisper` (string): Direction of audio to whisper into
- `app` (string, required): Application the snooping channel is placed into
- `appArgs` (string): The application arguments to pass to the Stasis application

##### channels.dial

Dial a created channel.

```js
await ari.channels.dial({ channelId });
```

- `channelId` (string, required): Channel's id
- `caller` (string): Channel ID of caller
- `timeout` (int): Dial timeout

##### channels.rtpstatistics

RTP stats on a channel.

```js
const rTPstat = await ari.channels.rtpstatistics({ channelId });
```

- `channelId` (string, required): Channel's id

##### channels.externalMedia

Start an External Media session.

```js
const channel = await ari.channels.externalMedia({ app, format });
```

- `channelId` (string): The unique id to assign the channel on creation.
- `app` (string, required): Stasis Application to place channel into
- `variables` (containers): The "variables" key in the body object holds variable key/value pairs to set on the channel on creation. Each variable value may be either a string or an object containing "value" (string) and optional "report_events" (boolean) to include updates for that variable in channel events (defaults to false). Other keys in the body object are interpreted as query parameters. Ex. { "endpoint": "SIP/Alice", "variables": { "CALLERID(name)": "Alice", "Call_State": { "value": "WaitingForAgent", "report_events": true } } }
- `external_host` (string): Hostname/ip:port or websocket_client connection ID of external host. May be empty for a websocket server connection.
- `encapsulation` (string): Payload encapsulation protocol. Must be 'none' for the websocket transport.
- `transport` (string): Transport protocol
- `connection_type` (string): Connection type (client/server). 'server' is only valid for the websocket transport.
- `format` (string, required): Format to encode audio in
- `direction` (string): External media direction
- `data` (string): An arbitrary data field
- `transport_data` (string): Transport-specific data. For websocket this is appended to the dialstring.
- `payload_type` (int): RTP payload type to send and receive media with, in the dynamic range 96-127. Only valid for the rtp encapsulation.

##### channels.transfer_progress

Inform the channel about the progress of the attended/blind transfer.

```js
await ari.channels.transfer_progress({ channelId, states });
```

- `channelId` (string, required): Channel's id
- `states` (string, required): The state of the progress

#### deviceStates

##### deviceStates.list

List all ARI controlled device states.

```js
const deviceStates = await ari.deviceStates.list();
```

##### deviceStates.get

Retrieve the current state of a device.

```js
const deviceState = await ari.deviceStates.get({ deviceName });
```

- `deviceName` (string, required): Name of the device

##### deviceStates.update

Change the state of a device controlled by ARI. (Note - implicitly creates the device state).

```js
await ari.deviceStates.update({ deviceName, deviceState });
```

- `deviceName` (string, required): Name of the device
- `deviceState` (string, required): Device state value

##### deviceStates.delete

Destroy a device-state controlled by ARI.

```js
await ari.deviceStates.delete({ deviceName });
```

- `deviceName` (string, required): Name of the device

#### endpoints

##### endpoints.list

List all endpoints.

```js
const endpoints = await ari.endpoints.list();
```

##### endpoints.sendMessage

Send a message to some technology URI or endpoint.

```js
await ari.endpoints.sendMessage({ to, from });
```

- `to` (string, required): The endpoint resource or technology specific URI to send the message to. Valid resources are pjsip, and xmpp.
- `from` (string, required): The endpoint resource or technology specific identity to send this message from. Valid resources are pjsip, and xmpp.
- `body` (string): The body of the message
- `variables` (containers): 

##### endpoints.refer

Refer an endpoint or technology URI to some technology URI or endpoint.

```js
await ari.endpoints.refer({ to, from, refer_to });
```

- `to` (string, required): The endpoint resource or technology specific URI that should be referred to somewhere. Valid resource is pjsip.
- `from` (string, required): The endpoint resource or technology specific identity to refer from.
- `refer_to` (string, required): The endpoint resource or technology specific URI to refer to.
- `to_self` (boolean): If true and "refer_to" refers to an Asterisk endpoint, the "refer_to" value is set to point to this Asterisk endpoint - so the referee is referred to Asterisk. Otherwise, use the contact URI associated with the endpoint.
- `variables` (containers): The "variables" key in the body object holds technology specific key/value pairs to append to the message. These can be interpreted and used by the various resource types; for example, the pjsip resource type will add the key/value pairs as SIP headers. The "display_name" key is used by the PJSIP technology. Its value will be prepended as a display name to the Refer-To URI.

##### endpoints.listByTech

List available endoints for a given endpoint technology.

```js
const endpoints = await ari.endpoints.listByTech({ tech });
```

- `tech` (string, required): Technology of the endpoints (pjsip,iax2,...)

##### endpoints.get

Details for an endpoint.

```js
const endpoint = await ari.endpoints.get({ tech, resource });
```

- `tech` (string, required): Technology of the endpoint
- `resource` (string, required): ID of the endpoint

##### endpoints.sendMessageToEndpoint

Send a message to some endpoint in a technology.

```js
await ari.endpoints.sendMessageToEndpoint({ tech, resource, from });
```

- `tech` (string, required): Technology of the endpoint
- `resource` (string, required): ID of the endpoint
- `from` (string, required): The endpoint resource or technology specific identity to send this message from. Valid resources are pjsip and xmpp.
- `body` (string): The body of the message
- `variables` (containers): 

##### endpoints.referToEndpoint

Refer an endpoint or technology URI to some technology URI or endpoint.

```js
await ari.endpoints.referToEndpoint({ tech, resource, from, refer_to });
```

- `tech` (string, required): Technology of the endpoint
- `resource` (string, required): ID of the endpoint
- `from` (string, required): The endpoint resource or technology specific identity to refer from.
- `refer_to` (string, required): The endpoint resource or technology specific URI to refer to.
- `to_self` (boolean): If true and "refer_to" refers to an Asterisk endpoint, the "refer_to" value is set to point to this Asterisk endpoint - so the referee is referred to Asterisk. Otherwise, use the contact URI associated with the endpoint.
- `variables` (containers): The "variables" key in the body object holds technology specific key/value pairs to append to the message. These can be interpreted and used by the various resource types; for example, the pjsip resource type will add the key/value pairs as SIP headers,

#### events

##### events.userEvent

Generate a user event.

```js
await ari.events.userEvent({ eventName, application });
```

- `eventName` (string, required): Event name
- `application` (string, required): The name of the application that will receive this event
- `source` (string): URI for event source (channel:{channelId}, bridge:{bridgeId}, endpoint:{tech}/{resource}, deviceState:{deviceName}
- `variables` (containers): The "variables" key in the body object holds custom key/value pairs to add to the user event. Ex. { "variables": { "key": "value" } }

##### events.claimChannel

Claim a broadcast channel for this application.

```js
await ari.events.claimChannel({ channelId, application });
```

- `channelId` (string, required): The ID of the channel to claim
- `application` (string, required): The name of the application claiming the channel

#### mailboxes

##### mailboxes.list

List all mailboxes.

```js
const mailboxes = await ari.mailboxes.list();
```

##### mailboxes.get

Retrieve the current state of a mailbox.

```js
const mailbox = await ari.mailboxes.get({ mailboxName });
```

- `mailboxName` (string, required): Name of the mailbox

##### mailboxes.update

Change the state of a mailbox. (Note - implicitly creates the mailbox).

```js
await ari.mailboxes.update({ mailboxName, oldMessages, newMessages });
```

- `mailboxName` (string, required): Name of the mailbox
- `oldMessages` (int, required): Count of old messages in the mailbox
- `newMessages` (int, required): Count of new messages in the mailbox

##### mailboxes.delete

Destroy a mailbox.

```js
await ari.mailboxes.delete({ mailboxName });
```

- `mailboxName` (string, required): Name of the mailbox

#### playbacks

##### playbacks.get

Get a playback's details.

```js
const playback = await ari.playbacks.get({ playbackId });
```

- `playbackId` (string, required): Playback's id

##### playbacks.stop

Stop a playback.

```js
await ari.playbacks.stop({ playbackId });
```

- `playbackId` (string, required): Playback's id

##### playbacks.control

Control a playback.

```js
await ari.playbacks.control({ playbackId, operation });
```

- `playbackId` (string, required): Playback's id
- `operation` (string, required): Operation to perform on the playback.

#### recordings

##### recordings.listStored

List recordings that are complete.

```js
const storedRecordings = await ari.recordings.listStored();
```

##### recordings.getStored

Get a stored recording's details.

```js
const storedRecording = await ari.recordings.getStored({ recordingName });
```

- `recordingName` (string, required): The name of the recording

##### recordings.deleteStored

Delete a stored recording.

```js
await ari.recordings.deleteStored({ recordingName });
```

- `recordingName` (string, required): The name of the recording

##### recordings.getStoredFile

Get the file associated with the stored recording.

```js
const file = await ari.recordings.getStoredFile({ recordingName });
```

- `recordingName` (string, required): The name of the recording

##### recordings.copyStored

Copy a stored recording.

```js
const storedRecording = await ari.recordings.copyStored({ recordingName, destinationRecordingName });
```

- `recordingName` (string, required): The name of the recording to copy
- `destinationRecordingName` (string, required): The destination name of the recording

##### recordings.getLive

List live recordings.

```js
const liveRecording = await ari.recordings.getLive({ recordingName });
```

- `recordingName` (string, required): The name of the recording

##### recordings.cancel

Stop a live recording and discard it.

```js
await ari.recordings.cancel({ recordingName });
```

- `recordingName` (string, required): The name of the recording

##### recordings.stop

Stop a live recording and store it.

```js
await ari.recordings.stop({ recordingName });
```

- `recordingName` (string, required): The name of the recording

##### recordings.pause

Pause a live recording.

```js
await ari.recordings.pause({ recordingName });
```

- `recordingName` (string, required): The name of the recording

##### recordings.unpause

Unpause a live recording.

```js
await ari.recordings.unpause({ recordingName });
```

- `recordingName` (string, required): The name of the recording

##### recordings.mute

Mute a live recording.

```js
await ari.recordings.mute({ recordingName });
```

- `recordingName` (string, required): The name of the recording

##### recordings.unmute

Unmute a live recording.

```js
await ari.recordings.unmute({ recordingName });
```

- `recordingName` (string, required): The name of the recording

#### sounds

##### sounds.list

List all sounds.

```js
const sounds = await ari.sounds.list();
```

- `lang` (string): Lookup sound for a specific language.
- `format` (string): Lookup sound in a specific format.

##### sounds.get

Get a sound's details.

```js
const sound = await ari.sounds.get({ soundId });
```

- `soundId` (string, required): Sound's id

### ARI events

##### ApplicationMoveFailed

Notification that trying to move a channel to another Stasis application failed.

```js
ari.on('ApplicationMoveFailed', (event, channel) => {});
```

- `channel` (Channel)
- `destination` (string)
- `args` (List[string]): Arguments to the application

##### ApplicationRegistered

Notification that a Stasis app has been registered.

```js
ari.on('ApplicationRegistered', (event) => {});
```

##### ApplicationReplaced

Notification that another WebSocket has taken over for an application. An application may only be subscribed to by a single WebSocket at a time. If multiple WebSockets attempt to subscribe to the same application, the newer WebSocket wins, and the older one receives this event.

```js
ari.on('ApplicationReplaced', (event) => {});
```

##### ApplicationUnregistered

Notification that a Stasis app has been unregistered.

```js
ari.on('ApplicationUnregistered', (event) => {});
```

##### BridgeAttendedTransfer

Notification that an attended transfer has occurred.

```js
ari.on('BridgeAttendedTransfer', (event, resources) => {});
```

- `transferer_first_leg` (Channel): First leg of the transferer
- `transferer_second_leg` (Channel): Second leg of the transferer
- `replace_channel` (Channel): The channel that is replacing transferer_first_leg in the swap
- `transferee` (Channel): The channel that is being transferred
- `transfer_target` (Channel): The channel that is being transferred to
- `result` (string): The result of the transfer attempt
- `is_external` (boolean): Whether the transfer was externally initiated or not
- `transferer_first_leg_bridge` (Bridge): Bridge the transferer first leg is in
- `transferer_second_leg_bridge` (Bridge): Bridge the transferer second leg is in
- `destination_type` (string): How the transfer was accomplished
- `destination_bridge` (string): Bridge that survived the merge result
- `destination_application` (string): Application that has been transferred into
- `destination_link_first_leg` (Channel): First leg of a link transfer result
- `destination_link_second_leg` (Channel): Second leg of a link transfer result
- `destination_threeway_channel` (Channel): Transferer channel that survived the threeway result
- `destination_threeway_bridge` (Bridge): Bridge that survived the threeway result

##### BridgeBlindTransfer

Notification that a blind transfer has occurred.

```js
ari.on('BridgeBlindTransfer', (event, resources) => {});
```

- `channel` (Channel): The channel performing the blind transfer
- `replace_channel` (Channel): The channel that is replacing transferer when the transferee(s) can not be transferred directly
- `transferee` (Channel): The channel that is being transferred
- `exten` (string): The extension transferred to
- `context` (string): The context transferred to
- `result` (string): The result of the transfer attempt
- `is_external` (boolean): Whether the transfer was externally initiated or not
- `bridge` (Bridge): The bridge being transferred

##### BridgeCreated

Notification that a bridge has been created.

```js
ari.on('BridgeCreated', (event, bridge) => {});
```

- `bridge` (Bridge)

##### BridgeDestroyed

Notification that a bridge has been destroyed.

```js
ari.on('BridgeDestroyed', (event, bridge) => {});
```

- `bridge` (Bridge)

##### BridgeMerged

Notification that one bridge has merged into another.

```js
ari.on('BridgeMerged', (event, resources) => {});
```

- `bridge` (Bridge)
- `bridge_from` (Bridge)

##### BridgeVideoSourceChanged

Notification that the source of video in a bridge has changed.

```js
ari.on('BridgeVideoSourceChanged', (event, bridge) => {});
```

- `bridge` (Bridge)
- `old_video_source_id` (string)

##### CallBroadcast

Notification that a channel is being broadcast to ARI applications for claiming.

```js
ari.on('CallBroadcast', (event, channel) => {});
```

- `channel` (Channel): The channel being broadcast.
- `caller` (string): The caller ID number.
- `called` (string): The called number.

##### CallClaimed

Notification that a broadcast channel has been successfully claimed by an ARI application.

```js
ari.on('CallClaimed', (event, channel) => {});
```

- `channel` (Channel): The channel that was claimed.
- `winner_app` (string): The name of the ARI application that claimed the channel.

##### ChannelCallerId

Channel changed Caller ID.

```js
ari.on('ChannelCallerId', (event, channel) => {});
```

- `caller_presentation` (int): The integer representation of the Caller Presentation value.
- `caller_presentation_txt` (string): The text representation of the Caller Presentation value.
- `channel` (Channel): The channel that changed Caller ID.

##### ChannelConnectedLine

Channel changed Connected Line.

```js
ari.on('ChannelConnectedLine', (event, channel) => {});
```

- `channel` (Channel): The channel whose connected line has changed.

##### ChannelCreated

Notification that a channel has been created.

```js
ari.on('ChannelCreated', (event, channel) => {});
```

- `channel` (Channel)

##### ChannelDestroyed

Notification that a channel has been destroyed.

```js
ari.on('ChannelDestroyed', (event, channel) => {});
```

- `cause` (int): Integer representation of the cause of the hangup
- `cause_txt` (string): Text representation of the cause of the hangup
- `tech_cause` (int): Integer representation of the technology-specific off-nominal cause of the hangup.
- `channel` (Channel)

##### ChannelDialplan

Channel changed location in the dialplan.

```js
ari.on('ChannelDialplan', (event, channel) => {});
```

- `channel` (Channel): The channel that changed dialplan location.
- `dialplan_app` (string): The application about to be executed.
- `dialplan_app_data` (string): The data to be passed to the application.

##### ChannelDtmfReceived

DTMF received on a channel. This event is sent when the DTMF ends. There is no notification about the start of DTMF

```js
ari.on('ChannelDtmfReceived', (event, channel) => {});
```

- `digit` (string): DTMF digit received (0-9, A-E, # or *)
- `duration_ms` (int): Number of milliseconds DTMF was received
- `channel` (Channel): The channel on which DTMF was received

##### ChannelEnteredBridge

Notification that a channel has entered a bridge.

```js
ari.on('ChannelEnteredBridge', (event, resources) => {});
```

- `bridge` (Bridge)
- `channel` (Channel)

##### ChannelHangupRequest

A hangup was requested on the channel.

```js
ari.on('ChannelHangupRequest', (event, channel) => {});
```

- `cause` (int): Integer representation of the cause of the hangup.
- `tech_cause` (int): Integer representation of the technology-specific off-nominal cause of the hangup.
- `soft` (boolean): Whether the hangup request was a soft hangup request.
- `channel` (Channel): The channel on which the hangup was requested.

##### ChannelHold

A channel initiated a media hold.

```js
ari.on('ChannelHold', (event, channel) => {});
```

- `channel` (Channel): The channel that initiated the hold event.
- `musicclass` (string): The music on hold class that the initiator requested.

##### ChannelLeftBridge

Notification that a channel has left a bridge.

```js
ari.on('ChannelLeftBridge', (event, resources) => {});
```

- `bridge` (Bridge)
- `channel` (Channel)

##### ChannelStateChange

Notification of a channel's state change.

```js
ari.on('ChannelStateChange', (event, channel) => {});
```

- `channel` (Channel)

##### ChannelTalkingFinished

Talking is no longer detected on the channel.

```js
ari.on('ChannelTalkingFinished', (event, channel) => {});
```

- `channel` (Channel): The channel on which talking completed.
- `duration` (int): The length of time, in milliseconds, that talking was detected on the channel

##### ChannelTalkingStarted

Talking was detected on the channel.

```js
ari.on('ChannelTalkingStarted', (event, channel) => {});
```

- `channel` (Channel): The channel on which talking started.

##### ChannelToneDetected

Tone was detected on the channel.

```js
ari.on('ChannelToneDetected', (event, channel) => {});
```

- `channel` (Channel): The channel the tone was detected on.

##### ChannelTransfer

transfer on a channel.

```js
ari.on('ChannelTransfer', (event) => {});
```

- `state` (string): Transfer State
- `refer_to` (ReferTo): Refer-To information with optionally both affected channels
- `referred_by` (ReferredBy): Referred-By SIP Header according rfc3892

##### ChannelUnhold

A channel initiated a media unhold.

```js
ari.on('ChannelUnhold', (event, channel) => {});
```

- `channel` (Channel): The channel that initiated the unhold event.

##### ChannelUserevent

User-generated event with additional user-defined fields in the object.

```js
ari.on('ChannelUserevent', (event, resources) => {});
```

- `eventname` (string): The name of the user event.
- `channel` (Channel): A channel that is signaled with the user event.
- `bridge` (Bridge): A bridge that is signaled with the user event.
- `endpoint` (Endpoint): A endpoint that is signaled with the user event.
- `userevent` (object): Custom Userevent data

##### ChannelVarset

Channel variable changed.

```js
ari.on('ChannelVarset', (event, channel) => {});
```

- `variable` (string): The variable that changed.
- `value` (string): The new value of the variable.
- `channel` (Channel): The channel on which the variable was set. If missing, the variable is a global variable.

##### ContactStatusChange

The state of a contact on an endpoint has changed.

```js
ari.on('ContactStatusChange', (event, endpoint) => {});
```

- `endpoint` (Endpoint)
- `contact_info` (ContactInfo)

##### DeviceStateChanged

Notification that a device state has changed.

```js
ari.on('DeviceStateChanged', (event, device_state) => {});
```

- `device_state` (DeviceState): Device state object

##### Dial

Dialing state has changed.

```js
ari.on('Dial', (event, resources) => {});
```

- `caller` (Channel): The calling channel.
- `peer` (Channel): The dialed channel.
- `forward` (string): Forwarding target requested by the original dialed channel.
- `forwarded` (Channel): Channel that the caller has been forwarded to.
- `dialstring` (string): The dial string for calling the peer channel.
- `dialstatus` (string): Current status of the dialing attempt to the peer.

##### EndpointStateChange

Endpoint state changed.

```js
ari.on('EndpointStateChange', (event, endpoint) => {});
```

- `endpoint` (Endpoint)

##### PeerStatusChange

The state of a peer associated with an endpoint has changed.

```js
ari.on('PeerStatusChange', (event, endpoint) => {});
```

- `endpoint` (Endpoint)
- `peer` (Peer)

##### PlaybackContinuing

Event showing the continuation of a media playback operation from one media URI to the next in the list.

```js
ari.on('PlaybackContinuing', (event, playback) => {});
```

- `playback` (Playback): Playback control object

##### PlaybackFinished

Event showing the completion of a media playback operation.

```js
ari.on('PlaybackFinished', (event, playback) => {});
```

- `playback` (Playback): Playback control object

##### PlaybackStarted

Event showing the start of a media playback operation.

```js
ari.on('PlaybackStarted', (event, playback) => {});
```

- `playback` (Playback): Playback control object

##### RESTResponse

REST over Websocket Response.

```js
ari.on('RESTResponse', (event) => {});
```

- `transaction_id` (string): Opaque transaction id. Will be whatever was specified on the original request.
- `request_id` (string): Opaque request id. Will be whatever was specified on the original request.
- `status_code` (int): HTTP status code
- `reason_phrase` (string): HTTP reason phrase
- `uri` (string): Original request resource URI
- `content_type` (string): The Content-Type of the message body.
- `message_body` (string): Response message body

##### RecordingFailed

Event showing failure of a recording operation.

```js
ari.on('RecordingFailed', (event, recording) => {});
```

- `recording` (LiveRecording): Recording control object

##### RecordingFinished

Event showing the completion of a recording operation.

```js
ari.on('RecordingFinished', (event, recording) => {});
```

- `recording` (LiveRecording): Recording control object

##### RecordingStarted

Event showing the start of a recording operation.

```js
ari.on('RecordingStarted', (event, recording) => {});
```

- `recording` (LiveRecording): Recording control object

##### StasisEnd

Notification that a channel has left a Stasis application.

```js
ari.on('StasisEnd', (event, channel) => {});
```

- `channel` (Channel)

##### StasisStart

Notification that a channel has entered a Stasis application.

```js
ari.on('StasisStart', (event, resources) => {});
```

- `args` (List[string]): Arguments to the application
- `channel` (Channel)
- `replace_channel` (Channel)

##### TextMessageReceived

A text message was received from an endpoint.

```js
ari.on('TextMessageReceived', (event, endpoint) => {});
```

- `message` (TextMessage)
- `endpoint` (Endpoint)

<!-- reference:end -->

## Examples

The [examples](examples) folder has complete applications for bridging, device
state, message waiting indication, originating, playback control, live call
monitoring (`snoop.mjs`), and call transfer (`call_transfer.mjs`). They read
`ARI_URL`, `ARI_USER`, and `ARI_PASSWORD` from the environment:

```bash
npm link && npm link @jfinstrom/ari-client
ARI_USER=user ARI_PASSWORD=secret node examples/example.mjs
```

## Development

```bash
npm ci
npm test
```

`npm test` runs eslint, then the `node:test` suites with coverage thresholds,
against a mocked ARI REST endpoint and websocket server.

The test fixtures are copies of the upstream Asterisk
[api-docs](https://github.com/asterisk/asterisk/tree/master/rest-api/api-docs).
The commit they came from is recorded in `test/fixtures/UPSTREAM`. To update the
fixtures and the reference above:

```bash
npm run update-fixtures
npm run docs
```

REST requests over the websocket, added in recent Asterisk versions, are not
implemented.

## License

Apache, Version 2.0. Copyright (c) 2014, Digium, Inc. All rights reserved.
