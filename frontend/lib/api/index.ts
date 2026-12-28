/**
 * Requests to the API in ../server. All functions fail with an ApiError.
 *
 * schema.d.ts describes the API. After a change there, run "npm run api:types".
 */
import createClient from "openapi-fetch"
import { currentPerson, getToken, signOut } from "@/lib/auth"
import { setting } from "@/lib/settings"
import { ApiError, type ApiProblem, toProblem } from "./errors"
import type { components, paths } from "./schema"

export { ApiError } from "./errors"

/** How long a request may take. Without an answer, it counts as failed. */
const TIMEOUT = 30_000

/** Only for functions like the ones below, and for those in lib/data. */
export const api = createClient<paths>({
  baseUrl: setting("NEXT_PUBLIC_API_URL"),
  fetch: sendAsPerson,
  // The browser would otherwise keep a copy of somebody's notes.
  cache: "no-store",
})

/** Adds the token. If it is refused, tries once more with a new one. */
async function sendAsPerson(request: Request): Promise<Response> {
  // The text of a request can only be sent once.
  const secondTry = request.clone()
  const response = await sendWith(request, await getToken())
  // 403: the email was confirmed after this token was made.
  if (response.status !== 401 && response.status !== 403) return response
  return sendWith(secondTry, await getToken(true))
}

function sendWith(request: Request, token: string): Promise<Response> {
  request.headers.set("Authorization", `Bearer ${token}`)
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(TIMEOUT)])
  return fetch(request, { signal })
}

type Answer<T> = {
  data?: T
  error?: components["schemas"]["Error"]
  response: Response
}

/** Waits for the answer, and turns everything that can go wrong into an ApiError. */
export async function send<T>(
  request: Promise<Answer<T>>
): Promise<T | undefined> {
  let answer: Answer<T>
  try {
    answer = await request
  } catch {
    // Firebase signs people out by itself if it refuses to renew the token. If
    // they are still signed in, then Firebase or the API could not be reached.
    throw new ApiError((await currentPerson()) ? "offline" : "unauthorized")
  }
  if (answer.response.ok) return answer.data
  const problem = toProblem(answer.response.status, answer.error?.code)
  // Also a new token was refused: signed out on all devices, or deleted.
  if (problem === "unauthorized") await signOut().catch(() => {})
  throw new ApiError(problem)
}

/** For requests that always have an answer with something in it. */
export function required<T>(answer: T | undefined): T {
  if (answer === undefined) throw new ApiError("unknown")
  return answer
}

export const problemOf = (error: unknown): ApiProblem =>
  error instanceof ApiError ? error.problem : "unknown"

/** Whether the API said that this does not exist (any more). */
export const isMissing = (error: unknown) => problemOf(error) === "not-found"

/** Shows that the API accepts this person. Their first request creates the user. */
export async function checkAccess(): Promise<void> {
  await send(api.GET("/api/v1/me"))
}

/** On all devices, also on this one: all tokens from before are refused. */
export async function signOutEverywhere(): Promise<void> {
  await send(api.POST("/api/v1/account/sign-out-everywhere"))
}
