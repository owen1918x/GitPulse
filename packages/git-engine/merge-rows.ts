import type { Row } from '@gitpulse/shared';

type Ordered = Pick<Row, 'ts' | 'hash'>;

interface Head<T extends Ordered = Ordered> {
  row: T
  index: number
  iterator: Iterator<T>
}

export function compareRows(a: Ordered, b: Ordered) {
  return a.ts - b.ts || a.hash.localeCompare(b.hash);
}

function compare(a: Head, b: Head) {
  // Reversing a stable ascending sort also reverses the source order on ties.
  return compareRows(a.row, b.row) || a.index - b.index;
}

function siftDown<T extends Ordered>(heap: Head<T>[], index: number) {
  const head = heap[index];
  while (index * 2 + 1 < heap.length) {
    let child = index * 2 + 1;
    if (child + 1 < heap.length && compare(heap[child + 1], heap[child]) > 0)
      child++;
    if (compare(head, heap[child]) >= 0)
      break;
    heap[index] = heap[child];
    index = child;
  }
  heap[index] = head;
}

// Each input is already newest first. Keep just one row per active repository.
export function* newestFirst<T extends Ordered>(sources: Iterable<T>[]): Generator<T> {
  const heap: Head<T>[] = [];
  const opened: Iterator<T>[] = [];
  try {
    for (const [index, source] of sources.entries()) {
      const iterator = source[Symbol.iterator]();
      opened.push(iterator);
      const first = iterator.next();
      if (!first.done)
        heap.push({ row: first.value, index, iterator });
    }
    for (let i = Math.floor(heap.length / 2) - 1; i >= 0; i--)
      siftDown(heap, i);
    while (heap.length) {
      const head = heap[0];
      yield head.row;
      const next = head.iterator.next();
      if (next.done) {
        const last = heap.pop()!;
        if (!heap.length)
          break;
        heap[0] = last;
      }
      else {
        head.row = next.value;
      }
      siftDown(heap, 0);
    }
  }
  finally {
    for (const iterator of opened) {
      try {
        iterator.return?.();
      }
      catch {
        // Keep closing the remaining SQLite cursors without masking a read error.
      }
    }
  }
}
