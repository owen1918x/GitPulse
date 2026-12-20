const OPEN_DIALOG = ':is([data-slot="dialog-content"], [data-slot="alert-dialog-content"])[data-state="open"]';

// Composited on top of the dialog's own animations so its entrance never replays.
const SHAKE: Keyframe[] = [0, -5, 5, -5, 5, 0].map(x => ({ transform: `translateX(${x}px)` }));

export function shakeDialog() {
  const dialogs = document.querySelectorAll<HTMLElement>(OPEN_DIALOG);
  const dialog = dialogs[dialogs.length - 1];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    || document.documentElement.dataset.reducedMotion === 'true';
  if (!dialog || reduced)
    return;
  for (const running of dialog.getAnimations()) {
    if (running.id === 'shake')
      running.cancel();
  }
  dialog.animate(SHAKE, { id: 'shake', duration: 400, easing: 'cubic-bezier(0.19, 1, 0.22, 1)', composite: 'add' });
}
