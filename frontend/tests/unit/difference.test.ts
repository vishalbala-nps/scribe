import { expect, it } from "vitest"
import { fromDifference } from "@/lib/autosave/difference"

it("shows short texts as they are", () => {
  expect(fromDifference("Milk", "Eggs")).toEqual(["Milk", "Eggs"])
  expect(fromDifference("", "Eggs")).toEqual(["", "Eggs"])
  expect(fromDifference("Same", "Same")).toEqual(["Same", "Same"])
})
it("starts at the line with the first difference", () => {
  expect(fromDifference("One\nTwo\nMilk", "One\nTwo\nMint")).toEqual([
    "… Milk",
    "… Mint",
  ])
  expect(fromDifference("One\nTwo", "One\nTwo\nThree")).toEqual([
    "… Two",
    "… Two\nThree",
  ])
})
it("shows the difference in a very long line, and not too much after it", () => {
  const start = "x".repeat(50_000)
  const [mine, theirs] = fromDifference(
    `${start}Milk${"y".repeat(9000)}`,
    `${start}Eggs`
  )
  expect(mine).toMatch(/^… x{100}Milky+ …$/)
  expect(mine.length).toBeLessThan(2200)
  expect(theirs).toMatch(/^… x{100}Eggs$/)
})
it("does not cut an emoji in half", () => {
  const start = "🏕".repeat(80)
  const [mine] = fromDifference(`${start}!Milk`, `${start}!Eggs`)
  expect(mine).toMatch(/^… 🏕+!Milk$/u)
  expect(mine.isWellFormed()).toBe(true)
})
