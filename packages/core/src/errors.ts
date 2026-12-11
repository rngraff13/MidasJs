/**
 * A structured framework error.
 *
 * `code` is stable and machine-readable; `details` carries the entities and
 * scopes involved so that both humans and agents can act on the failure.
 */
export class MidasError extends Error {
  override readonly name = "MidasError";

  constructor(
    readonly code: string,
    message: string,
    readonly details: Readonly<Record<string, unknown>> = {},
  ) {
    super(`[${code}] ${message}`);
  }
}
