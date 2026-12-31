'use strict';
// Called only in a disposable source copy. Next's built-in font test hook
// also substitutes font bytes, so the build never downloads Google Fonts.
module.exports = new Proxy({}, {
  get: () => "/* latin */\n@font-face {\n  font-family: 'Test';\n  src: url(https://fonts.invalid/test.woff2) format('woff2');\n}"
});
