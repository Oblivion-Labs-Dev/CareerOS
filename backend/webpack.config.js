module.exports = function (options) {
  const existingExternals = Array.isArray(options.externals)
    ? options.externals
    : options.externals
      ? [options.externals]
      : [];

  return {
    ...options,
    externals: [
      ...existingExternals,
      {
        'node:sqlite': 'commonjs node:sqlite',
      },
    ],
  };
};
