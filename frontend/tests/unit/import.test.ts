import { strToU8, zipSync, type Zippable } from "fflate"
import { expect, it, vi } from "vitest"

vi.mock("@/lib/auth", () => ({}))
vi.stubEnv("NEXT_PUBLIC_API_URL", "http://api.test")
const { readFiles } = await import("@/lib/import/read-files")
const { MAX_ZIP_NOTES } = await import("@/lib/import/read-zip")

const file = (name: string, content: string | Uint8Array<ArrayBuffer>) =>
  new File([content], name)
const zip = (files: Zippable) =>
  file("notes.zip", zipSync(files) as Uint8Array<ArrayBuffer>)
const read = (...files: File[]) => readFiles(files)

it("takes the title from the name and the text as it is", async () => {
  const text = "# Hello\r\n\r\n100% ünïcödé 🎉\n"
  expect(await read(file("Plan.md", text), file("a.b.MD", "x"))).toEqual({
    notes: [
      { folders: [], title: "Plan", content: text },
      { folders: [], title: "a.b", content: "x" },
    ],
    problems: [],
  })
})

it("puts notes of a zip into its folders", async () => {
  const { notes, problems } = await read(
    zip({
      "Loose.md": strToU8("1"),
      "Work/Plan.md": strToU8("2"),
      "Work/Trips/": new Uint8Array(),
      "Work/Trips/Röm.md": strToU8("3"),
      ".hidden/.env.md": strToU8("4"),
    })
  )
  expect(problems).toEqual([])
  expect(notes).toEqual([
    { folders: [], title: "Loose", content: "1" },
    { folders: ["Work"], title: "Plan", content: "2" },
    { folders: ["Work", "Trips"], title: "Röm", content: "3" },
    // A note can be called ".env", and then the export has such a file.
    { folders: [".hidden"], title: ".env", content: "4" },
  ])
})

it("says which files are left out, and why", async () => {
  const large = new Uint8Array(1_000_001).fill(97)
  const { notes, problems } = await read(
    file("Good.md", "ok"),
    file("large.md", large),
    file("photo.png", "x"),
    file("latin.md", new Uint8Array([0x47, 0x72, 0xfc, 0x6e])),
    file("binary.md", "a\0b"),
    zip({
      "In zip.md": strToU8("ok"),
      "Work/large.md": large,
      "Work/photo.png": strToU8("x"),
      "Work/binary.md": strToU8("a\0b"),
    })
  )
  expect(notes.map(({ title }) => title)).toEqual(["Good", "In zip"])
  expect(problems).toEqual([
    { file: "large.md", reason: "too large" },
    { file: "photo.png", reason: "not an .md file" },
    { file: "latin.md", reason: "not a text file" },
    { file: "binary.md", reason: "not a text file" },
    { file: "Work/large.md", reason: "too large" },
    { file: "Work/photo.png", reason: "not an .md file" },
    { file: "Work/binary.md", reason: "not a text file" },
  ])
})

it("a note may have exactly 1,000,000 bytes", async () => {
  const most = new Uint8Array(1_000_000).fill(97)
  const { notes } = await read(file("a.md", most), zip({ "b.md": most }))
  expect(notes.map(({ content }) => content.length)).toEqual([
    1_000_000, 1_000_000,
  ])
})

it("names that lead out of the zip only become names of folders", async () => {
  const { notes } = await read(
    zip({
      "../../up.md": strToU8("1"),
      "/etc/absolute.md": strToU8("2"),
      "a\\b\\windows.md": strToU8("3"),
      "./x//y.md": strToU8("4"),
      " / blank.md": strToU8("5"),
    })
  )
  expect(notes.map(({ folders, title }) => [...folders, title])).toEqual([
    ["up"],
    ["etc", "absolute"],
    ["a", "b", "windows"],
    ["x", "y"],
    ["blank"],
  ])
})

it("cuts names that the API would refuse, but no emoji in half", async () => {
  const { notes } = await read(
    zip({ [`${"f".repeat(300)}/${"t".repeat(499)}🎉.md`]: strToU8("x") })
  )
  expect(notes[0].folders).toEqual(["f".repeat(255)])
  expect(notes[0].title).toBe("t".repeat(499))
})

it("reads a zip that macOS made", async () => {
  // It writes names in UTF-8 without saying so, takes letters such as ö apart, and
  // adds files of its own.
  const made = zipSync({
    "Ro\u0308m/No\u0308te.md": strToU8("x"),
    "__MACOSX/Ro\u0308m/._No\u0308te.md": strToU8("y"),
    "Ro\u0308m/.DS_Store": strToU8("z"),
  })
  const view = new DataView(made.buffer)
  for (let i = 0; i < made.length - 4; i++) {
    const sign = view.getUint32(i, true)
    if (sign === 0x04034b50) view.setUint16(i + 6, 0, true)
    if (sign === 0x02014b50) view.setUint16(i + 8, 0, true)
  }
  expect(await read(file("a.zip", made as Uint8Array<ArrayBuffer>))).toEqual({
    notes: [{ folders: ["Röm"], title: "Nöte", content: "x" }],
    problems: [],
  })
})

const refused = async (content: Uint8Array | string) => {
  const result = await read(
    file("notes.zip", content as Uint8Array<ArrayBuffer>)
  )
  expect(result.notes).toEqual([])
  return result.problems
}

it("a broken zip is a problem, not an empty one", async () => {
  const good = zipSync({ "a.md": strToU8("hello ".repeat(100)) })
  const broken = [{ file: "notes.zip", reason: "cannot be opened" }]
  expect(await refused("no zip at all")).toEqual(broken)
  expect(await refused(good.slice(0, good.length / 2))).toEqual(broken)
  const damaged = good.slice()
  damaged.fill(0xff, 34, 44)
  expect(await refused(damaged)).toEqual(broken)
})

it("a forged size cannot fill the memory: no more is unpacked than was announced", async () => {
  const bomb = zipSync({ "a.md": new Uint8Array(5_000_000).fill(97) })
  const view = new DataView(bomb.buffer)
  for (let i = 0; i < bomb.length - 4; i++) {
    if (view.getUint32(i, true) === 0x02014b50) view.setUint32(i + 24, 10, true)
  }
  const { notes } = await read(
    file("notes.zip", bomb as Uint8Array<ArrayBuffer>)
  )
  expect(notes).toEqual([{ folders: [], title: "a", content: "a".repeat(10) }])
})

it("refuses a zip that is too large or has too many notes", async () => {
  const huge = file("notes.zip", "x")
  Object.defineProperty(huge, "size", { value: 50_000_001 })
  const bytes = vi.spyOn(huge, "arrayBuffer")
  expect((await read(huge)).problems).toEqual([
    { file: "notes.zip", reason: "too large" },
  ])
  expect(bytes).not.toHaveBeenCalled()

  const many: Zippable = {}
  for (let i = 0; i <= MAX_ZIP_NOTES; i++) many[`${i}.md`] = new Uint8Array()
  expect((await read(zip(many))).problems).toEqual([
    { file: "notes.zip", reason: "more than 10,000 notes" },
  ])

  const mb = new Uint8Array(1_000_000).fill(97)
  const unpacked: Zippable = {}
  for (let i = 0; i <= 200; i++) unpacked[`${i}.md`] = mb
  expect((await read(zip(unpacked))).problems).toEqual([
    { file: "notes.zip", reason: "too large when unpacked" },
  ])
})

it("a file that cannot be read does not stop the others", async () => {
  const gone = file("gone.md", "x")
  vi.spyOn(gone, "arrayBuffer").mockRejectedValue(new Error("NotFoundError"))
  expect(await read(gone, file("b.md", "y"))).toEqual({
    notes: [{ folders: [], title: "b", content: "y" }],
    problems: [{ file: "gone.md", reason: "cannot be read" }],
  })
})
