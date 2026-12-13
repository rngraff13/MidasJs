/** Called once, after the first inputs are set and before the view is first rendered. */
export interface OnInit {
  onInit(): void | Promise<void>;
}

/** One input's change, as passed to `onChanges()`. */
export interface InputChange<V> {
  /** The value before this change (`undefined` if the input had never been set). */
  readonly previous: V;
  /** The new value. */
  readonly current: V;
}

/**
 * The inputs that changed in one check, keyed by input name. Type it with the
 * Component (`InputChanges<this>`) to get each input's value type.
 */
export type InputChanges<T = Record<string, unknown>> = {
  readonly [K in keyof T]?: InputChange<T[K]>;
};

/**
 * Called when bound inputs change after initialization: once per check, with
 * every changed input, before the view updates. The first values are seen in
 * `onInit()`, so this never runs before it.
 */
export interface OnChanges {
  onChanges(changes: InputChanges<this>): void;
}

/** Called once, when the Component is removed from the application. */
export interface OnDestroy {
  onDestroy(): void;
}
