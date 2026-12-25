/**
 * Wrap `send` so that it is never called again before the last call is done and
 * `gapMs` have passed. Of the values that come in meanwhile only the newest is
 * sent: a slider that moves 100 times a second must not cause 100 writes.
 *
 * The first value goes out at once. The promise resolves when nothing is left.
 */
export function latestOnly<T>(send: (value: T) => Promise<unknown>, gapMs = 80): (value: T) => Promise<void> {
    let running: Promise<void> | null = null;
    const waiting: T[] = [];

    const run = async () => {
        try {
            while (waiting.length > 0) {
                await send(waiting.pop() as T);
                await new Promise((resolve) => setTimeout(resolve, gapMs));
            }
        } finally {
            running = null;
        }
    };
    return (value) => {
        waiting.length = 0;
        waiting.push(value);
        running ??= run();
        return running;
    };
}
