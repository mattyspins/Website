#!/bin/bash
set -euo pipefail
# Require an isolated network namespace even if the image is run manually.
node -e "if(Object.keys(require('node:os').networkInterfaces()).some(k=>k!=='lo')) throw Error('Loopback only')"
export npm_config_offline=true
export DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:1/mock
cd backend
node node_modules/prisma/build/index.js generate
npm run build
node node_modules/jest/bin/jest.js --config jest.bot.config.cjs --runInBand
cd ..
node .github/validation/frontend.cjs
