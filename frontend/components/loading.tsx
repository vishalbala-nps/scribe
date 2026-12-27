import { Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"

/** A turning circle in the middle of its place, or of the whole page. */
export function Loading({ page = false }: { page?: boolean }) {
  return (
    <div
      className={cn(
        "flex flex-1 items-center justify-center p-8",
        page && "min-h-svh"
      )}
    >
      <Loader2
        role="status"
        aria-label="Loading"
        className="size-6 animate-spin text-muted-foreground"
      />
    </div>
  )
}
