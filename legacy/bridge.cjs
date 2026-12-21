'use strict';

// One persistent worker. A batch gets fresh networks. Subsequent lines contain
// only observations, in fixed slots, with null after that world terminates.
const readline = require('node:readline');
const {Network} = require('./engine.js');
const graph = require('./graph.json');
const input = readline.createInterface({input: process.stdin, crlfDelay: Infinity});
let networks = [];

function handle(request) {
  if (!Array.isArray(request)) {
    const {count, options} = request;
    if (!Number.isInteger(count) || count < 1 || count > 48 ||
        !options || typeof options !== 'object' || Array.isArray(options)) {
      throw new Error('Invalid network batch');
    }
    networks = [];
    for (let i = 0; i < count; ++i) {
      networks.push(new Network(graph, {...options}));
    }
    return count;
  }
  if (!networks.length || request.length !== networks.length) {
    throw new Error('Uninitialised batch or observation count mismatch');
  }
  return request.map((obs, i) => {
    if (obs === null) {
      networks[i] = null;
      return null;
    }
    if (!networks[i] || !Array.isArray(obs) || obs.length !== 5 || !obs.every(Number.isFinite)) {
      throw new Error('Invalid five-channel observation or terminated slot');
    }
    const action = networks[i].step(obs);
    if (!Number.isInteger(action) || action < 0 || action > 2) {
      throw new Error('Controller produced an invalid action');
    }
    return action;
  });
}

input.on('line', line => {
  process.stdout.write(JSON.stringify(handle(JSON.parse(line))) + '\n');
});
