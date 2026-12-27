export type ApiProblem =
  | "not-found"
  | "conflict"
  | "too-long"
  | "offline"
  | "unauthorized"
  | "email-not-confirmed"
  | "unknown"

/** A request to the API that did not work. "problem" says what to do about it. */
export class ApiError extends Error {
  constructor(readonly problem: ApiProblem) {
    super(problem)
  }
}

export function toProblem(status: number, code?: string): ApiProblem {
  if (status === 401) return "unauthorized"
  if (status === 403 && code === "email_not_verified")
    return "email-not-confirmed"
  if (status === 404) return "not-found"
  if (status === 409) return "conflict"
  if (code === "title_too_long" || code === "content_too_long")
    return "too-long"
  return "unknown"
}
