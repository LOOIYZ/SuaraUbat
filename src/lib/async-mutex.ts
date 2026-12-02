// Serializes async operations within one Node.js process. Each repository
// instance owns one queue; the read–modify–write cycle holds it for its full
// duration so concurrent requests cannot overwrite each other's writes.
// Cross-instance consistency would require shared transactional storage.
export class AsyncMutex {
  private tail: Promise<unknown> = Promise.resolve();

  async withLock<T>(operation: () => Promise<T>): Promise<T> {
    const previous = this.tail;
    let release: () => void;
    this.tail = new Promise<void>((resolve) => {
      release = resolve;
    });

    await previous.catch(() => undefined);
    try {
      return await operation();
    } finally {
      // Release even when the operation rejects, so later requests proceed.
      release!();
    }
  }
}
