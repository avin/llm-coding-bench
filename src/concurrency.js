export async function runWithConcurrency(items, limit, worker) {
  const normalizedLimit = Math.max(1, Math.floor(limit));
  const results = new Array(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await worker(items[currentIndex], currentIndex);
    }
  }

  const workers = Array.from(
    { length: Math.min(normalizedLimit, items.length) },
    () => runWorker()
  );

  await Promise.all(workers);
  return results;
}
