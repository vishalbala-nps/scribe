import { FirebaseError } from "firebase/app"
import { beforeEach, expect, it, vi } from "vitest"

const sdk = vi.hoisted(() => ({
  signInWithEmailAndPassword: vi.fn(),
  signInWithPopup: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  reauthenticateWithCredential: vi.fn(),
  reauthenticateWithPopup: vi.fn(),
  browserPopupRedirectResolver: {},
  EmailAuthProvider: { PROVIDER_ID: "password", credential: vi.fn() },
  GoogleAuthProvider: class {
    setCustomParameters() {}
  },
}))
vi.mock("firebase/auth", () => sdk)
vi.mock("@/lib/auth/firebase", () => ({
  firebaseAuth: () => ({ currentUser: { email: "ada@example.test" } }),
}))
vi.stubGlobal("window", { location: { origin: "http://localhost:3000" } })

const {
  confirmWithGoogle,
  confirmWithPassword,
  signIn,
  signInWithGoogle,
  sendResetLink,
} = await import("@/lib/auth")

const fail = (code: string) => new FirebaseError(`auth/${code}`, "secret text")

beforeEach(() => vi.resetAllMocks())

/** What the dialog shows after this error of Firebase. */
async function message(code: string): Promise<string> {
  sdk.signInWithEmailAndPassword.mockRejectedValue(fail(code))
  const error = await signIn("ada@example.test", "x").catch((error) => error)
  return error.message
}

it("does not reveal who has an account", async () => {
  const same = new Set([
    await message("invalid-credential"),
    await message("wrong-password"),
    await message("user-not-found"),
  ])
  expect([...same]).toEqual(["The email or password is wrong."])
})

it("explains what a person can do something about", async () => {
  expect(await message("too-many-requests")).toContain("wait a few minutes")
  expect(await message("network-request-failed")).toContain("No connection")
})

it("never shows the text of Firebase's own errors", async () => {
  expect(await message("something-new")).toBe(
    "Something went wrong. Please try again."
  )
})

it("Google with an email that has another way to sign in", async () => {
  sdk.signInWithPopup.mockRejectedValue(
    fail("account-exists-with-different-credential")
  )
  await expect(signInWithGoogle()).rejects.toThrow("with your password")
})

it.each(["popup-closed-by-user", "cancelled-popup-request"])(
  "%s is not an error",
  async (code) => {
    sdk.signInWithPopup.mockRejectedValue(fail(code))
    expect(await signInWithGoogle()).toBe(false)
  }
)

it("a reset link for an unknown email looks like any other", async () => {
  sdk.sendPasswordResetEmail.mockRejectedValue(fail("user-not-found"))
  await expect(sendResetLink("ada@example.test")).resolves.toBeUndefined()
  sdk.sendPasswordResetEmail.mockRejectedValue(fail("too-many-requests"))
  await expect(sendResetLink("ada@example.test")).rejects.toThrow("Too many")
})

it("says that only the password is wrong if the email is known", async () => {
  for (const code of ["wrong-password", "invalid-credential"]) {
    sdk.reauthenticateWithCredential.mockRejectedValue(fail(code))
    await expect(confirmWithPassword("x")).rejects.toThrow(
      "This password is wrong."
    )
  }
  sdk.reauthenticateWithCredential.mockRejectedValue(fail("too-many-requests"))
  await expect(confirmWithPassword("x")).rejects.toThrow("wait a few minutes")
})

it("confirms nothing if Google's window was closed or shows somebody else", async () => {
  sdk.reauthenticateWithPopup.mockRejectedValue(fail("popup-closed-by-user"))
  expect(await confirmWithGoogle()).toBe(false)
  sdk.reauthenticateWithPopup.mockRejectedValue(fail("user-mismatch"))
  await expect(confirmWithGoogle()).rejects.toThrow("another Google account")
})
