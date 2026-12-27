import ts from 'typescript-eslint'
export default ts.config(...ts.configs.recommended, {
  rules: {
    '@typescript-eslint/no-explicit-any': 'off',
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    'no-empty': ['error', { allowEmptyCatch: true }],
    'no-debugger': 'error',
    'no-constant-condition': 'error',
    'no-duplicate-case': 'error',
    'no-unreachable': 'error',
  },
})
