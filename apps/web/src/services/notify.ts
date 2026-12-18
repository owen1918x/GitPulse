import { toast } from 'vue-sonner';

type Tone = 'success' | 'info' | 'warning' | 'error';
export function notify(message: string, tone: Tone = 'success') {
  toast[tone](message, { duration: tone === 'error' ? 7500 : 3800 });
}
