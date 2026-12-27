import { expect, it } from "vitest"
import { passwordProblem } from "@/lib/password"

it.each([
  ["1234567890", "1234567890", null],
  ["123456789", "123456789", "at least 10"],
  ["1234567890", "1234567891", "not the same"],
  ["", "", "at least 10"],
])("%o and %o: %o", (password, again, problem) => {
  if (problem) expect(passwordProblem(password, again)).toContain(problem)
  else expect(passwordProblem(password, again)).toBeNull()
})
