/**
 *  Client to ARI instance behaving as an EventEmitter for web socket events.
 *  The client contains properties representing ARI resources. Those properties
 *  themselves will contain properties representing callable operations on those
 *  resources.
 *
 *  @module ari-client
 *
 *  @copyright 2014, Digium, Inc.
 *  @license Apache License, Version 2.0
 *  @author Samuel Fortier-Galarneau <sgalarneau@digium.com>
 */

'use strict';

var util = require('util');
var events = require('events');

var WebSocket = require('ws');
var Promise = require('bluebird');

var _ = require('lodash');
var _resources = require('./resources.js');
var _swagger = require('./swagger.js');

// reconnect backoff
var RETRY_DELAY = 100;
var RETRY_MAX_DELAY = 10000;
var MAX_RETRIES = 10;

/**
 *  Client is an Event Emitter that allows root level resources
 *  to be accessed.
 *
 *  @class Client
 *  @constructor
 *  @param {string} url - The URL to the ARI instance
 *  @param {string} user - The username for the ARI instance
 *  @param {string} pass - The password for the ARI instance
 *  @prop {Connection} _connection - connection parts to an ARI instance
 *  @prop {Object} _instanceListeners - array of instance objects for
 *    instances that registered for scoped events keyed by event type
 */
function Client(baseUrl, user, pass) {
  var self = this;
  events.EventEmitter.call(self);

  // Store connection settings for prototype methods
  var parsedUrl = new URL(baseUrl);
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('ARI URL must use http or https');
  }
  /**
   * Connection parts to an ARI instance.
   *
   * @class Connection
   * @prop {string} protocol
   * @prop {string} host
   * @prop {string} hostname
   * @prop {string} user - username for ARI instance
   * @prop {string} pass - password for ARI instance
   */
  self._connection = {
    protocol: parsedUrl.protocol,
    host: parsedUrl.host,
    hostname: parsedUrl.hostname,
    // support optional path prefix in asterisk http.conf
    prefix: parsedUrl.pathname.replace(/\/+$/, ''),
    user: user,
    pass: pass
  };

  // Keep track of instance event listeners. once true means that the callback
  // will only be called once for the given event.
  //
  // {
  //   'eventType': [{'once': false, 'id': uniqueId, 'callback': callback}...],
  //   ...
  // }
  self._instanceListeners = {};

  // one entry per start() call that has not been stopped
  self._sessions = [];
}

// Make Client an Event Emitter
util.inherits(Client, events.EventEmitter);

/**
 *  The Authorization header for this client.
 *
 *  @memberof Client
 *  @method _authorization
 *  @returns {string} header value
 */
Client.prototype._authorization = function () {
  var pair = this._connection.user + ':' + this._connection.pass;
  return 'Basic ' + Buffer.from(pair).toString('base64');
};

/**
 *  Attaches the API endpoints and operations for those endpoints to the Client
 *  instance.
 *
 *  @memberof Client
 *  @method _attachApi
 *  @returns {Promise} promise - a promise that will resolve to a client
 */
Client.prototype._attachApi = function () {
  var self = this;
  var connection = self._connection;
  var root = util.format(
    '%s//%s%s/ari',
    connection.protocol,
    connection.host,
    connection.prefix
  );

  return Promise.resolve(_swagger.load(root, self._authorization())).then(
    function (swagger) {
      self._swagger = swagger;

      // Attach resources and operations to Client instance
      _.each(swagger.apis, function (api, resource) {
        self[resource] = {};
        _.each(api.operations, function (operation, name) {
          self[resource][name] = function (/* args..., callback */) {
            var args = _.toArray(arguments);
            var userCallback = _.isFunction(_.last(args)) ? _.last(args)
                                                          : undefined;

            return Promise.resolve(
              _resources.callOperation(self, operation, args[0])
            ).asCallback(userCallback);
          };
        });
      });

      // Attach resource creators to client to enable id generation. A string
      // first argument is used as the id, an object as values.
      _.each(_resources.knownTypes, function (resourceType) {
        self[resourceType] = function (id, values) {
          return _resources[resourceType](self, id, values);
        };
      });

      return self;
    }, function (err) {
      self.emit('APILoadError', err);
      throw err;
    });
};

/**
 *  Turns a web socket message into events.
 *
 *  @memberof Client
 *  @method _handleMessage
 *  @param {Buffer} msg - the web socket message
 */
Client.prototype._handleMessage = function (msg) {
  var self = this;
  var event;

  try {
    event = JSON.parse(msg);
    if (!_.isPlainObject(event)) {
      throw new Error('WebSocket message is not a JSON object');
    }
  } catch (err) {
    self.emit('WebSocketMessageError', err);
    return;
  }

  var eventModels = self._swagger.apis.events.models;
  var eventModel = Object.prototype.hasOwnProperty.call(eventModels, event.type)
    ? eventModels[event.type]
    : undefined;
  var resources = {};
  var instanceIds = [];

  // Pass in any property that is a known type as an object
  _.each(eventModel && eventModel.properties, function (prop) {
    if (_.includes(_resources.knownTypes, prop.dataType) &&
        _.isObject(event[prop.name])) {

      var instance = _resources[prop.dataType](self, event[prop.name]);
      resources[prop.name] = instance;

      // Keep track of which instance specific events we should emit
      var id = instance._id();
      if (!id ||
          !Object.prototype.hasOwnProperty.call(
            self._instanceListeners, event.type)) {
        return;
      }
      var instanceId = id.toString();
      var updatedListeners = [];

      _.each(self._instanceListeners[event.type], function (listener) {
        if (listener.id === instanceId) {
          // make sure we do not duplicate events for a given instance
          if (!_.includes(instanceIds, instanceId)) {
            instanceIds.push(instanceId);
          }

          // remove listeners that should only be invoked once
          if (!listener.once) {
            updatedListeners.push(listener);
          }
        } else {
          updatedListeners.push(listener);
        }
      });

      self._instanceListeners[event.type] = updatedListeners;
    }
  });

  var promoted = _.keys(resources).length;
  if (promoted === 1) {
    resources = resources[_.keys(resources)[0]];
  } else if (promoted === 0) {
    resources = undefined;
  }

  self.emit('*', event, resources);
  // an "error" event without a listener would crash the process
  if (_.isString(event.type) && event.type !== 'error') {
    self.emit(event.type, event, resources);
  }
  // If appropriate, emit instance specific events
  _.each(instanceIds, function (instanceId) {
    self.emit(util.format('%s-%s', event.type, instanceId), event, resources);
  });
};

/**
 *  Creates the web socket connection, subscribing to the given apps.
 *
 *  @memberof Client
 *  @method start
 */
Client.prototype.start = function (apps, subscribeAll, callback) {
  var self = this;

  // Perform argument renaming for backwards compatibility
  if (typeof subscribeAll === 'function') {
    callback = subscribeAll;
    subscribeAll = null;
  }

  return new Promise(function(resolve, reject) {
    var query = new URLSearchParams({
      app: _.isArray(apps) ? apps.join(',') : String(apps)
    });
    if (subscribeAll) {
      query.set('subscribeAll', 'true');
    }
    var wsUrl = util.format(
      '%s://%s%s/ari/events?%s',
      (self._connection.protocol === 'https:' ? 'wss' : 'ws'),
      self._connection.host,
      self._connection.prefix,
      query
    );

    var session = {closed: false, socket: null, timer: null};
    var retries = 0;
    // no effect once the initial connection has settled
    session.cancel = function () {
      reject(new Error('Client stopped before the WebSocket connected'));
    };
    self._sessions.push(session);

    connect();

    /**
     *  Connects to the application via WebSocket.
     */
    function connect () {
      var socket = new WebSocket(wsUrl, {
        headers: {authorization: self._authorization()}
      });
      var error;
      session.socket = self._ws = socket;
      self._wsClosed = false;

      socket.on('open', function () {
        // reset backoff when we successfully connect
        retries = 0;
        self.emit('WebSocketConnected');
        // no effect when an automatic reconnect succeeds
        resolve();
      });
      socket.on('error', function (err) {
        // "close" always follows
        error = err;
      });
      socket.on('message', function (msg) {
        if (!session.closed) {
          self._handleMessage(msg);
        }
      });
      socket.on('pong', function () {
        self.emit('pong');
      });
      socket.on('close', function () {
        if (!session.closed) {
          reconnect(error);
        }
      });
    }

    /**
     *  Attempts to reconnect to the WebSocket with exponential backoff.
     *
     *  @param {Error} [err] - error object
     */
    function reconnect(err) {
      if (retries >= MAX_RETRIES) {
        var msg = err ? err.message : 'unknown';
        // no effect if the initial connection succeeded
        reject(new Error('Connection attempts exceeded WebSocketMaxRetries. ' +
          msg));
        self.emit('WebSocketMaxRetries', err);
      } else {
        session.timer = setTimeout(
          connect,
          Math.min(RETRY_DELAY * Math.pow(2, retries), RETRY_MAX_DELAY)
        );
        retries += 1;
        self.emit('WebSocketReconnecting', err);
      }
    }
  }).asCallback(callback);
};

/**
 *  Closes the web socket connection.
 *
 *  @memberof Client
 *  @method stop
 */
Client.prototype.stop = function () {
  var self = this;

  self._wsClosed = true;
  _.each(self._sessions.splice(0), function (session) {
    session.closed = true;
    clearTimeout(session.timer);
    session.socket.close();
    session.cancel();
  });
};

/**
 *  Pings the web socket
 *
 *  @memberof Client
 *  @method ping
 */
Client.prototype.ping = function () {
  var self = this;

  if (self._wsClosed || !self._ws || self._ws.readyState !== WebSocket.OPEN) {
    return;
  }
  self._ws.ping();
};

/**
 *  Create an instance of Client using the provided connection options and call
 *  the provided callback once the API has been attached to the Client.
 *
 *  @method connect
 *  @memberof module:ari-client
 *  @param {string} url - The URL to the ARI instance
 *  @param {string} user - The username for the ARI instance
 *  @param {string} pass - The password for the ARI instance
 *  @param {Client-clientCallback} cb -
 *    The callback to be called upon connection
 *  @returns {Promise} promise - a promise that will resolve to a client
 */
module.exports.connect = function (baseUrl, user, pass,
    /**
     *  @callback connectCallback
     *  @memberof module:ari-client
     *  @param {Error} err - error object if any, null otherwise
     *  @param {Client} ari - ARI client instance
     */
    callback) {

  return Promise.try(function () {
    var client = new Client(baseUrl, user, pass);
    client.setMaxListeners(0);
    return client._attachApi();
  }).asCallback(callback);
};
