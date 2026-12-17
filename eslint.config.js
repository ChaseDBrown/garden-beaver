import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'playwright-report', 'test-results'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/constants/storageKeys.ts', 'src/**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.property.name=/^(getItem|setItem|removeItem)$/][callee.object.name=/^(localStorage|sessionStorage)$/][arguments.0.type=/^(Literal|TemplateLiteral)$/]",
          message:
            'Define browser storage keys in src/constants/storageKeys.ts instead of passing inline literals.',
        },
        {
          selector:
            "CallExpression[callee.property.name=/^(getItem|setItem|removeItem)$/][callee.object.property.name=/^(localStorage|sessionStorage)$/][arguments.0.type=/^(Literal|TemplateLiteral)$/]",
          message:
            'Define browser storage keys in src/constants/storageKeys.ts instead of passing inline literals.',
        },
      ],
    },
  },
  {
    files: ['vite.config.ts', 'vite-plugin-vision-proxy.ts', 'scripts/**/*.mjs'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
    rules: {
      'react-hooks/rules-of-hooks': 'off',
      'react-refresh/only-export-components': 'off',
    },
  },
  {
    files: ['playwright.config.ts', 'e2e/**/*.ts'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      'react-hooks/rules-of-hooks': 'off',
      'react-refresh/only-export-components': 'off',
    },
  },
);
