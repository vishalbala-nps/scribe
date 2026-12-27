import { cn } from "@/lib/utils"

/**
 * Slides its content open or shut. "inert" keeps the Tab key and clicks away
 * from it as soon as it starts to shut.
 */
export function Collapse({
  open,
  children,
}: {
  open: boolean
  children: React.ReactNode
}) {
  return (
    <div
      inert={!open}
      className={cn(
        "grid transition-all duration-300 motion-reduce:transition-none",
        open ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr] opacity-0"
      )}
    >
      {/* The padding leaves room for the ring around a focused field. */}
      <div className="-mx-1 min-h-0 overflow-hidden px-1">{children}</div>
    </div>
  )
}
