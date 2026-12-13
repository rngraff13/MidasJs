import type { RuntimeErrorCode } from "./error-codes.js";

/**
 * A structured framework error.
 *
 * `code` is stable and machine-readable; `details` carries the entities and
 * scopes involved so that both humans and agents can act on the failure.
 */
export class MidasError extends Error {
  override readonly name = "MidasError";

  constructor(
    /** A stable code, e.g. `SERVICE_NOT_REGISTERED`; the error code reference explains each one. */
    readonly code: RuntimeErrorCode,
    message: string,
    /** Structured context, such as the names involved. */
    readonly details: Readonly<Record<string, unknown>> = {},
  ) {
    super(`[${code}] ${message}`);
  }
}
