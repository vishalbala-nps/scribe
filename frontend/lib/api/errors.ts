import type { components } from "./schema"

export type ApiProblem =
  | "not-found"
  | "conflict"
  | "too-long"
  | "folder-cycle"
  | "name-required"
  | "name-too-long"
  | "offline"
  | "unauthorized"
  | "email-not-confirmed"
  | "unknown"

/** A request to the API that did not work. "problem" says what to do about it. */
export class ApiError extends Error {
  constructor(
    readonly problem: ApiProblem,
    /** After a "conflict" about the text of a note: the note as it is now. */
    readonly note?: components["schemas"]["FullNote"]
  ) {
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
  if (code === "folder_cycle") return "folder-cycle"
  if (code === "name_required") return "name-required"
  if (code === "name_too_long") return "name-too-long"
  return "unknown"
}
