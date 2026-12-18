import { VueQueryPlugin } from '@tanstack/vue-query';
import { createPinia } from 'pinia';
import { createApp } from 'vue';
import { useApp } from '@/client';
import router from '@/router';
import App from './App.vue';
import 'vue-sonner/style.css';
import './styles/index.css';

const app = createApp(App);
app.config.errorHandler = e => useApp().notify(e instanceof Error ? e.message : String(e), 'error');
app.use(createPinia()).use(router).use(VueQueryPlugin).mount('#app');
