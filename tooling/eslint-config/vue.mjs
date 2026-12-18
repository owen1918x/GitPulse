export default [
  {
    files: ['apps/web/**/*.vue'],
    rules: { 'vue/multi-word-component-names': 'off' },
  },
  {
    files: ['apps/web/src/services/dialog.ts'],
    rules: { 'no-alert': 'off' },
  },
];
