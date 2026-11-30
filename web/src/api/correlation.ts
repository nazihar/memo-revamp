/**
 * The reference a failed request shows (redesign E03 T5, design §6): the backend gives every request a correlation id
 * and echoes it in `X-Request-Id` (ADR-0016, `CorrelationIdFilter`), the id its logs carry. A thrown problem gets it as
 * `correlationId`, so `ErrorState` and `SectionError` can show "Reference: {id}" for support. The id is a UUID the
 * server re-renders, never client text.
 */
export const CORRELATION_HEADER = 'X-Request-Id'

/** The generated client's error interceptor: a problem body thrown for [response] gains its correlation id. */
export function withCorrelationId(error: unknown, response: Response | undefined): unknown {
  const id = response?.headers.get(CORRELATION_HEADER)
  // Only a parsed problem body: a plain object (an Error or anything else stays as it was thrown).
  if (!id || typeof error !== 'object' || error === null || Object.getPrototypeOf(error) !== Object.prototype) {
    return error
  }
  return { ...error, correlationId: id }
}
