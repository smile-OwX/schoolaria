import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'dev-dist/**/*', 'node_modules/**/*', 'release/**/*', 'android/**/*', 'ios/**/*', 'build/**/*']
  },
  firebaseRulesPlugin.configs['flat/recommended']
];
