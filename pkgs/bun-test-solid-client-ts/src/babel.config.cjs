// @io-wall-ok environment build
// @ts-check
const path = require('node:path');
const { getConfig } = require('@lingui/conf');

const REPO_ROOT = path.resolve(__dirname, '../../..');

const linguiConfig = getConfig({
  configPath: path.resolve(REPO_ROOT, 'lingui.solid.config.ts'),
});

module.exports = function (api) {
  api.cache(
    () => `${process.env.NODE_ENV ?? ''}:${process.env.VITE_TEST_HOOKS ?? ''}`
  );
  return {
    presets: [
      [
        require.resolve('@babel/preset-typescript'),
        { isTSX: true, allExtensions: true, allowDeclareFields: true },
      ],
    ],
    plugins: [
      [require.resolve('@solidjs/babel-plugin'), { generate: 'dom' }],
      [
        require.resolve('@lingui/babel-plugin-lingui-macro'),
        { descriptorFields: 'all', linguiConfig },
      ],
      require.resolve('@babel/plugin-transform-explicit-resource-management'),
    ],
  };
};
