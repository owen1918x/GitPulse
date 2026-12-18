import conventional from '@commitlint/config-conventional';

export default {
  rules: { ...conventional.rules, 'header-max-length': [2, 'always', 108], 'subject-case': [0] },
};
