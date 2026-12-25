'use strict';
// Separate, ephemeral demo. Never load a file-backed profile or merchant keys.
const { createServer } = require('../server.js');
const server = createServer({ file: ':memory:', origin: '', env: { DAWN_PAY_MODE: 'demo' } });
server.listen(Number(process.env.PORT || 3013), '127.0.0.1', () => {
  console.log('Лавка без списаний · http://127.0.0.1:' + server.address().port + '/');
  console.log('Профили и заказы удаляются при остановке демонстрации.');
});
