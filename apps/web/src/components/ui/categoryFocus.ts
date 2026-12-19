// 方向键只移动焦点，由 Enter 或空格触发分类自身的切换确认。
export function moveCategoryFocus(event: KeyboardEvent) {
  const { currentTarget, target, key } = event;
  if (
    event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
    || !(currentTarget instanceof HTMLElement) || !(target instanceof HTMLButtonElement)
    || !['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)
  ) {
    return;
  }
  const items = Array.from(currentTarget.querySelectorAll<HTMLButtonElement>(':scope > button[aria-pressed]:enabled'));
  const index = items.indexOf(target);
  if (index < 0 || items.length < 2)
    return;
  const vertical = items[0].offsetTop !== items[1].offsetTop;
  let next: number;
  if (key === 'Home')
    next = 0;
  else if (key === 'End')
    next = items.length - 1;
  else if (key === (vertical ? 'ArrowDown' : 'ArrowRight'))
    next = (index + 1) % items.length;
  else if (key === (vertical ? 'ArrowUp' : 'ArrowLeft'))
    next = (index + items.length - 1) % items.length;
  else
    return;
  event.preventDefault();
  items[next].focus();
}
