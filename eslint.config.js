// ESLint v9 flat config.
// Quiet by default — warnings are noise during build, errors only.

export default [
  {
    files: ['src/**/*.js', 'src/**/*.mjs'], // [[Crew Rig Arc]] S5: the barrel comes under lint too
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        // Browser
        window: 'readonly',
        document: 'readonly',
        navigator: 'readonly',
        console: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        requestAnimationFrame: 'readonly',
        cancelAnimationFrame: 'readonly',
        performance: 'readonly',
        localStorage: 'readonly',
        sessionStorage: 'readonly',
        indexedDB: 'readonly',
        fetch: 'readonly',
        Image: 'readonly',
        Audio: 'readonly',
        ImageData: 'readonly',
        Worker: 'readonly',
        URL: 'readonly',
        URLSearchParams: 'readonly',
        // Web Worker context (terrainWorker.js, settlementBakeWorker.js)
        self: 'readonly',
        postMessage: 'readonly',
        onmessage: 'writable',
        OffscreenCanvas: 'readonly',
      },
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-undef': 'error',
      'no-console': 'off', // allow during dev; tighten later
      'prefer-const': 'error',
      // Allow `== null` — the idiomatic null-or-undefined check.
      // Everything else still must be ===.
      eqeqeq: ['error', 'always', { null: 'ignore' }],
    },
  },
];
