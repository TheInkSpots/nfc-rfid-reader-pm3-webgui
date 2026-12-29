export interface MutexStatus {
  busy: boolean;
  currentLabel: string | null;
  queueLength: number;
}

/**
 * Single-flight async mutex ensuring only ONE pm3 command ever accesses
 * the Proxmark3 serial port at a time.
 */
export class SerialMutex {
  private queue: Array<() => void> = [];
  private locked = false;
  private activeLabel: string | null = null;

  public getStatus(): MutexStatus {
    return {
      busy: this.locked,
      currentLabel: this.activeLabel,
      queueLength: this.queue.length,
    };
  }

  public isBusy(): boolean {
    return this.locked;
  }

  public async runExclusive<T>(label: string, fn: () => Promise<T>): Promise<T> {
    if (this.locked) {
      await new Promise<void>((resolve) => {
        this.queue.push(resolve);
      });
    }

    this.locked = true;
    this.activeLabel = label;

    try {
      return await fn();
    } finally {
      const next = this.queue.shift();
      if (next) {
        next();
      } else {
        this.locked = false;
        this.activeLabel = null;
      }
    }
  }
}
