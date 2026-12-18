// Inputs are integral Git seconds. Cache local dates/hours within one query,
// falling back to exact formatting across local hour, day and DST boundaries.
export function bucketFormatter(formatter: Intl.DateTimeFormat) {
  const buckets = new Map<number, string | null>();
  return (seconds: number) => {
    const start = Math.floor(seconds / 900) * 900;
    let stable = buckets.get(start);
    if (stable === undefined) {
      const first = formatter.format(start * 1000);
      stable = first === formatter.format((start + 899) * 1000) ? first : null;
      if (buckets.size < 36000)
        buckets.set(start, stable);
    }
    return stable ?? formatter.format(seconds * 1000);
  };
}
