import { beforeEach, expect, it, vi } from "vitest"

const auth = vi.hoisted(() => ({
  getToken: vi.fn(),
  signOut: vi.fn(),
  currentPerson: vi.fn(),
}))
vi.mock("@/lib/auth", () => auth)
vi.stubEnv("NEXT_PUBLIC_API_URL", "http://api.test")

const { checkAccess, signOutEverywhere } = await import("@/lib/api")

const requests: { url: string; method: string; token: string | null }[] = []
let answers: (Response | Error)[] = []

const problem = (status: number, code = "x") =>
  Response.json({ status, code, title: "" }, { status })

beforeEach(() => {
  requests.length = 0
  vi.clearAllMocks()
  auth.getToken.mockImplementation(async (fresh = false) =>
    fresh ? "new" : "old"
  )
  auth.signOut.mockResolvedValue(undefined)
  auth.currentPerson.mockResolvedValue({ id: "ada" })
  vi.stubGlobal("fetch", async (request: Request) => {
    requests.push({
      url: request.url,
      method: request.method,
      token: request.headers.get("Authorization"),
    })
    const answer = answers.shift()
    if (!answer || answer instanceof Error) throw answer
    return answer
  })
})

it("sends the token in the header, never in the address", async () => {
  answers = [Response.json({ id: "ada" })]
  await checkAccess()
  expect(requests).toEqual([
    { url: "http://api.test/api/v1/me", method: "GET", token: "Bearer old" },
  ])
})

it.each([
  ["401", problem(401, "unauthorized")],
  ["a 403 for the email", problem(403, "email_not_verified")],
])("tries once more with a new token after %s", async (_, refusal) => {
  answers = [refusal, new Response(null, { status: 204 })]
  await signOutEverywhere()
  expect(requests.map(({ method, token }) => [method, token])).toEqual([
    ["POST", "Bearer old"],
    ["POST", "Bearer new"],
  ])
  expect(auth.signOut).not.toHaveBeenCalled()
})

it("signs out if a new token is refused too", async () => {
  answers = [problem(401), problem(401)]
  await expect(checkAccess()).rejects.toMatchObject({ problem: "unauthorized" })
  expect(requests).toHaveLength(2)
  expect(auth.signOut).toHaveBeenCalledOnce()
})

it.each([
  [403, "email_not_verified", "email-not-confirmed", 2],
  [403, "other", "unknown", 2],
  [404, "not_found", "not-found", 1],
  [409, "version_conflict", "conflict", 1],
  [500, "internal_error", "unknown", 1],
])(
  "%i %s is %s, and nobody is signed out",
  async (status, code, name, sent) => {
    answers = [problem(status, code), problem(status, code)]
    await expect(checkAccess()).rejects.toMatchObject({ problem: name })
    expect(requests).toHaveLength(sent)
    expect(auth.signOut).not.toHaveBeenCalled()
  }
)

it("an answer that is not from the API is an error", async () => {
  answers = [new Response("<html>Bad gateway</html>", { status: 502 })]
  await expect(checkAccess()).rejects.toMatchObject({ problem: "unknown" })
})

it("without an answer, nobody is signed out", async () => {
  answers = [new TypeError("Failed to fetch")]
  await expect(checkAccess()).rejects.toMatchObject({ problem: "offline" })
  expect(auth.signOut).not.toHaveBeenCalled()
})

it.each([
  ["Firebase cannot be reached", { id: "ada" }, "offline"],
  ["Firebase has signed the person out", null, "unauthorized"],
])("sends nothing without a token: %s", async (_, person, name) => {
  auth.getToken.mockRejectedValue(new Error("no token"))
  auth.currentPerson.mockResolvedValue(person)
  await expect(checkAccess()).rejects.toMatchObject({ problem: name })
  expect(requests).toEqual([])
})
