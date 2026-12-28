import type { Page } from "@playwright/test"
import { test } from "./fake-api"
import { expect } from "./fixtures"
import {
  changePerson,
  createPerson,
  dashboard,
  deletePerson,
  dialog,
  linksFor,
  logOut,
  NEW_PASSWORD,
  newEmail,
  openDialog,
  PASSWORD,
  problem,
  signIn,
  signUp,
} from "./people"

const WRONG = "The email or password is wrong."

/** All cookies, as "name=value". */
const cookies = async (page: Page) =>
  (await page.context().cookies()).map(({ name, value }) => `${name}=${value}`)
/** How the server answers "/" for this browser, before any script runs. */
async function homepage(page: Page) {
  const answer = await page.request.get("/", { maxRedirects: 0 })
  return `${answer.status()} ${answer.headers().location ?? ""}`.trim()
}

test.describe("signing in", () => {
  test("leads to the dashboard, and lasts after a reload", async ({
    page,
    api,
  }) => {
    const { email } = await createPerson()
    await signIn(page, email)
    await expect(page).toHaveURL("/dashboard")
    await expect(page.getByText(email)).toBeVisible()
    expect(api.requests).toEqual(["GET /me"])

    await page.reload()
    await expect(page.getByText(email)).toBeVisible()
    // Only Firebase keeps the sign-in. Scribe's cookie does not say who it is.
    const kept = await page.evaluate(() => [
      ...Object.keys(localStorage),
      ...Object.keys(sessionStorage),
    ])
    expect(kept.filter((key) => !key.startsWith("firebase:"))).toEqual([])
    expect(await cookies(page)).toEqual(["signed-in=1"])
  })

  test("whoever is signed in gets from the landing page to the dashboard", async ({
    page,
  }) => {
    const { email } = await createPerson()
    await signIn(page, email)
    await expect(page.getByText(email)).toBeVisible()
    // The server says so, so the landing page is never seen.
    expect(await homepage(page)).toBe("307 /dashboard")
    await page.goto("/")
    await expect(page).toHaveURL("/dashboard")
    await page.getByRole("link", { name: "Scribe" }).click()
    await expect(page.getByText(email)).toBeVisible()
  })

  test("without the cookie, the landing page leads to the dashboard", async ({
    page,
    context,
  }) => {
    const { email } = await createPerson()
    await signIn(page, email)
    await expect(page.getByText(email)).toBeVisible()
    await context.clearCookies()
    await page.goto("/")
    await expect(page).toHaveURL("/dashboard")
    await expect(page.getByText(email)).toBeVisible()
    expect(await cookies(page)).toEqual(["signed-in=1"])
  })

  test("a wrong cookie opens nothing, and does not go round in circles", async ({
    page,
    context,
    baseURL,
    api,
  }) => {
    await context.addCookies([{ name: "signed-in", value: "1", url: baseURL! }])
    const opened: string[] = []
    page.on("request", (request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame())
        opened.push(new URL(request.url()).pathname)
    })
    await page.goto("/").catch(() => null)
    await expect(
      page.getByRole("heading", { name: "Your thoughts, organized." })
    ).toBeVisible()
    await page.waitForTimeout(500)
    expect(opened).toEqual(["/", "/dashboard", "/"])
    expect(await cookies(page)).toEqual([])
    expect(api.requests).toEqual([])
  })

  test("whoever is not signed in gets from the dashboard to the landing page", async ({
    page,
    api,
  }) => {
    await page.goto("/dashboard")
    await expect(page).toHaveURL("/")
    expect(api.requests).toEqual([])
  })

  // The same message, so nobody can find out who has an account.
  test("a wrong password and an unknown email look the same", async ({
    page,
  }) => {
    const { email } = await createPerson()
    for (const [who, password] of [
      [email, "wrong-password"],
      [newEmail(), PASSWORD],
    ]) {
      await signIn(page, who, password)
      const form = dialog(page, "Sign in")
      await expect(form.getByRole("alert")).toHaveText(WRONG)
      await expect(form.getByLabel("Email")).toHaveValue(who)
      await expect(form.getByLabel("Password", { exact: true })).toHaveValue(
        password
      )
    }

    // The next try works from here.
    const form = dialog(page, "Sign in")
    await form.getByLabel("Email").fill(email)
    await form.getByLabel("Password", { exact: true }).fill(PASSWORD)
    await form.getByLabel("Password", { exact: true }).press("Enter")
    await expect(page).toHaveURL("/dashboard")
  })

  test("a disabled account cannot sign in", async ({ page }) => {
    const { id, email } = await createPerson()
    await changePerson(id, { disableUser: true })
    await signIn(page, email)
    await expect(problem(page)).toHaveText("This account has been disabled.")
  })

  test("without internet, the dialog says so and keeps the text", async ({
    page,
    context,
  }) => {
    const { email } = await createPerson()
    await openDialog(page, "Sign in")
    await page.waitForLoadState("networkidle")
    await context.setOffline(true)
    const form = dialog(page, "Sign in")
    await form.getByLabel("Email").fill(email)
    await form.getByLabel("Password", { exact: true }).fill(PASSWORD)
    const send = form.getByRole("button", { name: "Sign in", exact: true })
    await send.click()
    await expect(form.getByRole("alert")).toContainText("No connection")
    await expect(form.getByLabel("Email")).toHaveValue(email)

    await context.setOffline(false)
    await send.click()
    await expect(page).toHaveURL("/dashboard")
  })

  test("a double click sends the form once", async ({ page }) => {
    const { email } = await createPerson()
    let sent = 0
    await page.route("**/accounts:signInWithPassword*", async (route) => {
      sent++
      await new Promise((resolve) => setTimeout(resolve, 300))
      await route.continue()
    })
    await openDialog(page, "Sign in")
    const form = dialog(page, "Sign in")
    await form.getByLabel("Email").fill(email)
    await form.getByLabel("Password", { exact: true }).fill(PASSWORD)
    const send = form.getByRole("button", { name: "Sign in", exact: true })
    await send.evaluate((button: HTMLButtonElement) => {
      button.click()
      button.click()
    })
    await expect(send).toBeDisabled()
    await expect(page).toHaveURL("/dashboard")
    expect(sent).toBe(1)
  })
})

test.describe("creating an account", () => {
  test("asks to confirm the email first", async ({ page, api }) => {
    const email = newEmail()
    await signUp(page, email)
    await expect(page).toHaveURL("/dashboard")
    await expect(
      page.getByRole("heading", { name: "Check your email" })
    ).toBeVisible()
    await expect(page.getByText(email)).toBeVisible()
    expect(await linksFor(email)).toHaveLength(1)

    await page.getByRole("button", { name: "I have confirmed it" }).click()
    await expect(problem(page)).toContainText("Not confirmed yet")
    expect(api.requests).toEqual([])
  })

  for (const [name, password, again, message] of [
    ["different passwords", PASSWORD, NEW_PASSWORD, "not the same"],
    ["a short password", "short", "short", "at least 10 characters"],
  ]) {
    test(`${name} send nothing`, async ({ page }) => {
      const email = newEmail()
      await signUp(page, email, password, again)
      const form = dialog(page, "Create an account")
      await expect(form.getByRole("alert")).toContainText(message)
      await expect(form.getByLabel("Email")).toHaveValue(email)
      await expect(form.getByLabel("Confirm password")).toHaveValue(again)
      expect(await linksFor(email)).toEqual([])
    })
  }

  test("the name is shown once the email is confirmed", async ({ page }) => {
    const email = newEmail()
    await signUp(page, email)
    await expect(page.getByText("We sent a link to")).toBeVisible()
    await page.goto((await linksFor(email))[0])
    await page.getByRole("button", { name: "Confirm my email" }).click()
    await page.getByRole("link", { name: "Continue to Scribe" }).click()
    await expect(
      page.getByRole("banner").getByRole("button", { name: "Ada Lovelace" })
    ).toBeVisible()
  })

  test("if only the name is not saved, the account can still be used", async ({
    page,
  }) => {
    const email = newEmail()
    await page.route("**/accounts:update*", (route) => route.abort())
    await signUp(page, email)
    await expect(page.getByText("We sent a link to")).toBeVisible()
    expect(await linksFor(email)).toHaveLength(1)
  })

  test("an email that is taken is an error", async ({ page }) => {
    const { email } = await createPerson()
    await signUp(page, email)
    await expect(problem(page)).toContainText(
      "There is already an account with this email."
    )
  })

  test("if the email cannot be sent, it can be sent again", async ({
    page,
  }) => {
    const email = newEmail()
    await page.route("**/accounts:sendOobCode*", (route) => route.abort())
    await signUp(page, email)
    await expect(page.getByText("We could not send a link")).toBeVisible()
    await page.unroute("**/accounts:sendOobCode*")

    await page.getByRole("button", { name: "Send again" }).click()
    await expect(page.getByText("We sent a link to")).toBeVisible()
    await expect(
      page.getByRole("button", { name: /Send again in/ })
    ).toBeDisabled()
    expect(await linksFor(email)).toHaveLength(1)
  })
})

test.describe("confirming the email", () => {
  test("works in the same browser, after a click", async ({ page }) => {
    const email = newEmail()
    await signUp(page, email)
    await expect(page.getByText("We sent a link to")).toBeVisible()
    const [link] = await linksFor(email)

    // Opening it is not enough: some mail programs open every link.
    await page.goto(link)
    await expect(page).toHaveURL("/auth/action")
    const confirm = page.getByRole("button", { name: "Confirm my email" })
    await expect(confirm).toBeVisible()
    expect(await linksFor(email)).toHaveLength(1)

    await confirm.click()
    await page.getByRole("link", { name: "Continue to Scribe" }).click()
    await expect(dashboard(page)).toBeVisible()
  })

  test("the waiting tab notices it when the person comes back", async ({
    page,
    context,
  }) => {
    const email = newEmail()
    await signUp(page, email)
    await expect(page.getByText("We sent a link to")).toBeVisible()
    const [link] = await linksFor(email)
    const other = await context.newPage()
    await other.goto(link)
    await other.getByRole("button", { name: "Confirm my email" }).click()
    await expect(other.getByText("Your email is confirmed")).toBeVisible()

    await page.evaluate(() =>
      document.dispatchEvent(new Event("visibilitychange"))
    )
    await expect(dashboard(page)).toBeVisible()
  })

  test("works in another browser, and the button then lets the person in", async ({
    page,
    browser,
  }) => {
    const email = newEmail()
    await signUp(page, email)
    await expect(page.getByText("We sent a link to")).toBeVisible()
    const [link] = await linksFor(email)
    const phone = await browser.newPage()
    await phone.goto(link)
    await phone.getByRole("button", { name: "Confirm my email" }).click()
    await phone.getByRole("link", { name: "Continue to Scribe" }).click()
    // Nobody is signed in there.
    await expect(phone).toHaveURL("/")

    await phone.goto(link)
    await phone.getByRole("button", { name: "Confirm my email" }).click()
    await expect(problem(phone)).toContainText("already used")
    await phone.close()

    await page.getByRole("button", { name: "I have confirmed it" }).click()
    await expect(dashboard(page)).toBeVisible()
  })

  test("a link that is opened twice still says that it worked", async ({
    page,
  }) => {
    const email = newEmail()
    await signUp(page, email)
    await expect(page.getByText("We sent a link to")).toBeVisible()
    const [link] = await linksFor(email)
    for (let time = 0; time < 2; time++) {
      await page.goto(link)
      await page.getByRole("button", { name: "Confirm my email" }).click()
      await expect(page.getByText("Your email is confirmed")).toBeVisible()
    }
  })

  // The token from before still says that the email is not confirmed.
  test("the token is renewed if the email was confirmed elsewhere", async ({
    page,
    api,
  }) => {
    const { id, email } = await createPerson({ confirmed: false })
    await signIn(page, email)
    await expect(page.getByText("Check your email")).toBeVisible()
    await changePerson(id, { emailVerified: true })
    await page.reload()
    await expect(dashboard(page)).toBeVisible()
    expect(api.requests).toEqual(["GET /me", "GET /me"])
    expect(api.tokens[0]).not.toBe(api.tokens[1])
  })
})

test.describe("resetting the password", () => {
  const askForLink = async (
    page: Parameters<typeof signIn>[0],
    email: string
  ) => {
    await openDialog(page, "Sign in")
    await dialog(page, "Sign in").getByLabel("Email").fill(email)
    await page.getByRole("button", { name: "Forgot password?" }).click()
    const form = dialog(page, "Reset password")
    await expect(form.getByLabel("Email")).toHaveValue(email)
    await form.getByRole("button", { name: "Send reset link" }).click()
    return form.getByRole("status")
  }

  test("does not say who has an account", async ({ page }) => {
    const { email } = await createPerson()
    const unknown = newEmail()
    const known = await (await askForLink(page, email)).textContent()
    const other = await (await askForLink(page, unknown)).textContent()
    expect(known).toContain("If there is an account")
    expect(known!.replace(email, "")).toBe(other!.replace(unknown, ""))
    expect(await linksFor(email)).toHaveLength(1)
    expect(await linksFor(unknown)).toEqual([])
  })

  test("signs out all devices, and only the new password works", async ({
    page,
    browser,
    api,
  }) => {
    const { email } = await createPerson()
    const phone = await browser.newContext()
    await api.on(phone)
    const old = await phone.newPage()
    await signIn(old, email)
    await expect(dashboard(old)).toBeVisible()
    // The times of a sign-in are whole seconds.
    await page.waitForTimeout(1100)

    await expect(await askForLink(page, email)).toBeVisible()
    const [link] = await linksFor(email)
    await page.goto(link)
    await expect(page).toHaveURL("/auth/action")
    await expect(page.getByText(email)).toBeVisible()
    const save = page.getByRole("button", { name: "Save new password" })
    const confirm = page.getByLabel("Confirm password")
    await page.getByLabel("New password").fill(NEW_PASSWORD)
    await confirm.fill("something-else")
    await save.click()
    await expect(problem(page)).toContainText("not the same")
    await confirm.fill(NEW_PASSWORD)
    await save.click()
    await expect(page.getByText("Your password is changed")).toBeVisible()
    expect(api.requests).toContain("POST /account/sign-out-everywhere")

    await old.reload()
    await expect(old).toHaveURL("/")
    await phone.close()

    await page.getByRole("link", { name: "Go to sign in" }).click()
    await expect(page).toHaveURL("/")
    await signIn(page, email, PASSWORD)
    await expect(problem(page)).toHaveText(WRONG)
    await signIn(page, email, NEW_PASSWORD)
    await expect(dashboard(page)).toBeVisible()

    await page.goto(link)
    await expect(problem(page)).toContainText("already used")
  })

  test("says so if the other devices could not be signed out", async ({
    page,
    api,
  }) => {
    const { email } = await createPerson()
    await expect(await askForLink(page, email)).toBeVisible()
    const [link] = await linksFor(email)
    api.broken = "offline"
    await page.goto(link)
    await page.getByLabel("New password").fill(NEW_PASSWORD)
    await page.getByLabel("Confirm password").fill(NEW_PASSWORD)
    await page.getByRole("button", { name: "Save new password" }).click()
    await expect(problem(page)).toContainText("up to an hour")

    api.broken = null
    await page.getByRole("button", { name: "Try again" }).click()
    await expect(page.getByRole("status")).toContainText("on all devices")
    expect(api.requests).toEqual(["POST /account/sign-out-everywhere"])
    // Nobody stays signed in on the computer where the link was opened.
    await page.goto("/dashboard")
    await expect(page).toHaveURL("/")
  })
})

test.describe("the links in emails", () => {
  for (const address of [
    "/auth/action",
    "/auth/action?mode=verifyEmail",
    "/auth/action?mode=recoverEmail&oobCode=x",
    "/auth/action?mode=resetPassword&oobCode=wrong",
  ]) {
    test(`${address} does not work`, async ({ page }) => {
      await page.goto(address)
      await expect(page.getByText("This link does not work")).toBeVisible()
      await expect(page).toHaveURL("/auth/action")
    })
  }

  test("cannot lead to another website", async ({ page }) => {
    const email = newEmail()
    await signUp(page, email)
    await expect(page.getByText("We sent a link to")).toBeVisible()
    const link = new URL((await linksFor(email))[0], "http://localhost:3200")
    link.searchParams.set("continueUrl", "https://evil.example")
    await page.goto(link.href)
    await page.getByRole("button", { name: "Confirm my email" }).click()
    const next = page.getByRole("link", { name: "Continue to Scribe" })
    await expect(next).toHaveAttribute("href", "/dashboard")
    await expect(page.locator('a[href*="evil"]')).toHaveCount(0)
    await next.click()
    await expect(page).toHaveURL("/dashboard")
  })
})

test.describe("staying signed in", () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.install()
  })

  test("a tab that was open for hours gets a new token", async ({
    page,
    api,
  }) => {
    const { email } = await createPerson()
    await signIn(page, email)
    await expect(dashboard(page)).toBeVisible()
    api.broken = 500
    await page.reload()
    await expect(problem(page)).toContainText("still signed in")
    api.broken = null

    await page.clock.fastForward("02:00:00")
    const renewed = page.waitForRequest("**/securetoken.googleapis.com/**")
    await page.getByRole("button", { name: "Try again" }).click()
    await renewed
    await expect(dashboard(page)).toBeVisible()
  })
})

test.describe("when something cannot be reached", () => {
  for (const broken of ["offline", 500] as const) {
    test(`the API (${broken}): nobody is signed out`, async ({ page, api }) => {
      const { email } = await createPerson()
      api.broken = broken
      await signIn(page, email)
      await expect(problem(page)).toContainText("still signed in")
      await expect(page).toHaveURL("/dashboard")

      api.broken = null
      await page.getByRole("button", { name: "Try again" }).click()
      await expect(dashboard(page)).toBeVisible()
    })
  }

  test("Firebase: nobody is signed out", async ({ page, context }) => {
    const { email } = await createPerson()
    await signIn(page, email)
    await expect(dashboard(page)).toBeVisible()
    await context.route("http://localhost:9198/**", (route) => route.abort())
    await page.reload()
    // The token is still good, and the API can be reached.
    await expect(dashboard(page)).toBeVisible()
  })
})

test.describe("signing out", () => {
  test("ends it in all tabs, and going back does not help", async ({
    page,
    context,
  }) => {
    const { email } = await createPerson()
    await signIn(page, email)
    await expect(page.getByText(email)).toBeVisible()
    const other = await context.newPage()
    await other.goto("/dashboard")
    await expect(other.getByText("open in another tab")).toBeVisible()

    await logOut(page, email)
    await expect(page).toHaveURL("/")
    await expect(other).toHaveURL("/")
    expect(await cookies(page)).toEqual([])
    expect(await homepage(page)).toBe("200")

    await page.goBack().catch(() => null)
    await expect(page.getByText(email)).toHaveCount(0)
    await page.goto("/dashboard")
    await expect(page).toHaveURL("/")
  })

  test("on all devices ends it here at the next request", async ({
    page,
    api,
  }) => {
    const { id, email } = await createPerson()
    await signIn(page, email)
    await expect(page.getByText(email)).toBeVisible()
    await page.waitForTimeout(1100)
    api.signOutEverywhere(id)
    await page.reload()
    await expect(page).toHaveURL("/")
    // Once with the token it had, and once with a new one.
    expect(api.requests).toEqual(["GET /me", "GET /me", "GET /me"])
    // Really signed out, so it does not go round in circles.
    await page.waitForTimeout(500)
    await expect(page).toHaveURL("/")
    expect(await cookies(page)).toEqual([])
  })

  test("a deleted account is signed out", async ({ page }) => {
    const { id, email } = await createPerson()
    await signIn(page, email)
    await expect(page.getByText(email)).toBeVisible()
    await deletePerson(id)
    await page.reload()
    await expect(page).toHaveURL("/")
    expect(await cookies(page)).toEqual([])
  })
})
