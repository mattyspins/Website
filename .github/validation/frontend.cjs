'use strict';

const { spawn } = require('node:child_process');
const { createServer } = require('node:http');
const { once } = require('node:events');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Server } = require('../../backend/node_modules/socket.io');

async function run() {
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.method !== 'GET') {
      res.writeHead(405);
      return res.end('{"success":false}');
    }
    res.end('{"success":true,"mock":true,"data":[]}');
  });
  const io = new Server(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const url = 'http://127.0.0.1:' + server.address().port;
    assert.equal((await (await fetch(url + '/api/check')).json()).mock, true);
    assert.equal((await fetch(url + '/api/check', {method:'POST'})).status, 405);
    const socket = await fetch(url + '/socket.io/?EIO=4&transport=polling');
    assert.match(await socket.text(), /^0\{"sid":/);
    const cwd = fs.mkdtempSync(path.resolve('mock-frontend-'));
    fs.cpSync('frontend', cwd, {
      recursive: true,
      filter: file => !/^(node_modules|\.env.*|\.next|vercel\.json)$/.test(path.basename(file))
    });
    fs.symlinkSync(path.resolve('frontend/node_modules'), path.join(cwd, 'node_modules'), 'junction');
    // Replace even the fallback literals in this temporary copy only.
    for (const file of ['next.config.js', 'lib/authPersistence.ts']) {
      const target = path.join(cwd, file);
      const source = fs.readFileSync(target, 'utf8');
      fs.writeFileSync(target, source.replaceAll('https://website-production-ece1.up.railway.app', url));
    }
    const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'build'], {
      cwd, stdio: 'inherit',
      env: {
        PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
        TEMP: process.env.TEMP, TMP: process.env.TMP, HOME: process.env.HOME,
        NODE_OPTIONS: '--require=' + path.join(__dirname, 'loopback.cjs'),
        NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1',
        NEXT_PUBLIC_API_URL: url, NEXT_PUBLIC_SOCKET_URL: url,
        NEXT_FONT_GOOGLE_MOCKED_RESPONSES: path.join(__dirname, 'fonts.cjs')
      }
    });
    const [code] = await once(child, 'exit');
    assert.equal(code, 0);
    const config = JSON.parse(fs.readFileSync(path.join(cwd, '.next/required-server-files.json')));
    assert.equal(config.config.env.NEXT_PUBLIC_API_URL, url);
    require('./check-output.cjs')(cwd);
    console.log('Loopback API and Socket.IO validation passed');
  } finally {
    io.close();
    server.closeAllConnections();
  }
}

run().catch(err => { console.error(err.message); process.exitCode = 1; });
