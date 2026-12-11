export type Listener<T> = (value: T) => void;

/** A minimal synchronous event source used for Component outputs. */
export class EventEmitter<T = void> {
  private readonly listeners = new Set<Listener<T>>();

  emit(...args: T extends void ? [value?: T] : [value: T]): void {
    const value = args[0] as T;
    for (const listener of [...this.listeners]) {
      listener(value);
    }
  }

  /** Registers a listener and returns a function that removes it. */
  subscribe(listener: Listener<T>): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

/** The value type carried by an `EventEmitter`. */
export type EmittedValue<E> = E extends EventEmitter<infer V> ? V : never;
