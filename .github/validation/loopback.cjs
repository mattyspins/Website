'use strict';
// Secondary check for Node clients. Docker's network namespace is the boundary.
const { Socket } = require('node:net');
const connect = Socket.prototype.connect;
Socket.prototype.connect = function (...args) {
  const options = Array.isArray(args[0]) ? args[0][0] : args[0];
  const host = typeof options === 'object' ? options.host : args[1];
  if (host && typeof host === 'string' && !['127.0.0.1', '::1'].includes(host)) {
    throw Error('External network disabled in validation');
  }
  return connect.apply(this, args);
};
