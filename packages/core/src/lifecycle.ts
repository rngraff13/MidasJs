/** Called once, after the first inputs are set and before the view is first rendered. */
export interface OnInit {
  onInit(): void | Promise<void>;
}

/** Called once, when the Component is removed from the application. */
export interface OnDestroy {
  onDestroy(): void;
}
