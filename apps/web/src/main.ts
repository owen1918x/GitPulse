import { VueQueryPlugin } from '@tanstack/vue-query';
import { createPinia } from 'pinia';
import { createApp } from 'vue';
import { useApp } from '@/client';
import router from '@/router';
import App from './App.vue';
import '@fontsource-variable/jetbrains-mono';
import 'vue-sonner/style.css';
import './styles/index.css';

if (window.gitpulseDesktop)
  document.documentElement.dataset.windowType = 'electron';

function syncDocumentVisibility() {
  if (document.hidden)
    document.documentElement.dataset.documentHidden = '';
  else
    delete document.documentElement.dataset.documentHidden;
}
syncDocumentVisibility();
document.addEventListener('visibilitychange', syncDocumentVisibility);

const app = createApp(App);
app.config.errorHandler = e => useApp().notify(e instanceof Error ? e.message : String(e), 'error');
app.use(createPinia()).use(router).use(VueQueryPlugin).mount('#app');
