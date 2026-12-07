import { baseConfig } from '../eslint.config.base.mjs';

export default [
  ...baseConfig,
  {
    files: ['src/engine/**/*.ts'],
    rules: {
      // The engine must be deterministic: no ambient randomness or clock.
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use the seeded RNG in the engine.' },
        { object: 'Date', property: 'now', message: 'The engine must not read the clock.' },
      ],
    },
  },
];
