import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'nexus_ai_manager/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
