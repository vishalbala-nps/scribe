import { Avatar } from "radix-ui"
import type { Person } from "@/lib/auth"
import { initialsOf } from "@/lib/initials"
import { cn } from "@/lib/utils"

/** The initials, until the picture from Google is loaded, or if there is none. */
export function PersonPicture({
  person: { name, email, picture },
  className,
}: {
  person: Person
  className?: string
}) {
  return (
    <Avatar.Root
      aria-hidden
      className={cn(
        "flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-xs",
        className
      )}
    >
      <Avatar.Image
        src={picture}
        alt=""
        // Google does not need to know which page shows it.
        referrerPolicy="no-referrer"
        className="size-full object-cover"
      />
      <Avatar.Fallback>{initialsOf(name || email)}</Avatar.Fallback>
    </Avatar.Root>
  )
}
