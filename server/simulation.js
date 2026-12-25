'use strict';
// Combat simulation can take many milliseconds on late levels. Keep it off
// the HTTP event loop, and never wait for it inside a SQLite transaction.
const { Worker, isMainThread, parentPort } = require('node:worker_threads');
if (!isMainThread) {
  const verify = require('../src/replay').verifier();
  parentPort.on('message', (input) => {
    const { state, checkpoint } = input;
    try {
      const battle = verify(input);
      if (checkpoint) parentPort.postMessage(battle.status === 'battle' ? {} : null);
      else {
        const result = battle.finish(state);
        parentPort.postMessage(
          result ? { state, won: result.won && !result.away, score: result.score } : null,
        );
      }
    } catch {
      parentPort.postMessage(null);
    }
  });
}
function simulations() {
  const workers = new Set(),
    waiting = [];
  const max = Math.min(2, Math.max(1, require('node:os').availableParallelism() - 1));
  let closed = false;
  function dispatch() {
    while (!closed && waiting.length) {
      const idle = Array.from(workers).filter((w) => !w.job);
      let worker = idle.find((w) => w.lastPlayer === waiting[0].input.player) || idle[0];
      if (!worker) {
        if (workers.size >= max) return;
        worker = new Worker(__filename);
        workers.add(worker);
        worker.on('message', (value) => {
          worker.job.resolve(value);
          worker.job = null;
          dispatch();
        });
        worker.on('error', () => worker.terminate());
        worker.on('exit', () => {
          workers.delete(worker);
          worker.job?.reject(Error('Simulation stopped'));
          dispatch();
        });
      }
      worker.job = waiting.shift();
      worker.lastPlayer = worker.job.input.player;
      worker.postMessage(worker.job.input);
    }
  }
  return {
    run(input) {
      if (closed || waiting.length >= 24) throw Object.assign(Error('busy'), { status: 503, code: 'busy' });
      return new Promise((resolve, reject) => {
        waiting.push({ input, resolve, reject });
        dispatch();
      });
    },
    close() {
      closed = true;
      for (const job of waiting) job.reject(Error('Simulation stopped'));
      for (const worker of workers) worker.terminate();
    },
  };
}
module.exports = simulations;
