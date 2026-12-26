import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['node_modules/**', 'android/**/build/**', 'android/.gradle/**'] },
  ...tseslint.configs.recommended,
  { files: ['**/*.{js,mjs}'], languageOptions: { sourceType: 'module' } },
  { files: ['**/*.js'], languageOptions: { globals: { module: 'readonly', require: 'readonly', __dirname: 'readonly' } } },
);
