export async function pool<T, R>(
    concurrency: number,
    items: T[],
    fn: (item: T) => Promise<R>
): Promise<R[]> {
    const results: R[] = [];
    const queue = items.entries();

    const workers = Array(Math.min(concurrency, items.length)).fill(null).map(async () => {
        for (const [idx, item] of queue) {
            results[idx] = await fn(item);
        }
    });

    await Promise.all(workers);
    return results;
}
