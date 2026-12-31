'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function checkOutput(root) {
  const dir = path.join(root, '.next');
  const config = JSON.parse(fs.readFileSync(path.join(dir, 'required-server-files.json')));
  const origin = config.config.env.NEXT_PUBLIC_API_URL;
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  for (const target of ['static', 'server']) {
    const folder = path.join(dir, target);
    for (const name of fs.readdirSync(folder, { recursive: true })) {
      if (!/\.(js|html|json|rsc|txt)$/.test(name)) continue;
      if (!fs.statSync(path.join(folder, name)).isFile()) continue;
      const data = fs.readFileSync(path.join(folder, name));
      assert.ok(!data.includes('website-production-ece1.up.railway.app'),
        'Production API reference in generated output');
    }
  }
}
module.exports = checkOutput;
