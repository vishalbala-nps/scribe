import AdmZip from "adm-zip"
import { NextResponse } from "next/server"
import { exportPaths } from "@/lib/export-names"
import getNotes from "@/lib/getNotes"

const CHUNK_SIZE = 64 * 1024

/** Vercel limits normal responses to 4.5 MB, but not streamed ones. */
function streamOf(buffer: Buffer) {
  let position = 0
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (position >= buffer.length) return controller.close()
      controller.enqueue(new Uint8Array(buffer.subarray(position, position + CHUNK_SIZE)))
      position += CHUNK_SIZE
    },
  })
}

export async function GET() {
  try {
    const { notes, folders } = await getNotes()
    const zip = new AdmZip()
    for (const { path, note } of exportPaths(notes, folders)) {
      zip.addFile(path, Buffer.from(note.content, "utf-8"))
    }
    return new NextResponse(streamOf(zip.toBuffer()), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="scribe-notes.zip"',
        "Cache-Control": "no-store",
      },
    })
  } catch {
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 })
  }
}
