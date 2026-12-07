import nextVitals from 'eslint-config-next/core-web-vitals';
import globals from 'globals';
import { baseConfig } from '../eslint.config.base.mjs';

const config = [
  ...nextVitals,
  ...baseConfig,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
    settings: {
      next: { rootDir: import.meta.dirname },
    },
  },
];

export default config;
