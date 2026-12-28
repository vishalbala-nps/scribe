import { Loader2 } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { PersonPicture } from "@/components/dashboard/person-picture"
import { FormError } from "@/components/form-error"
import { FormField } from "@/components/form-field"
import { Button } from "@/components/ui/button"
import { changeName, type Person } from "@/lib/auth"
import { useAction } from "@/lib/use-action"

const MAX_NAME_LENGTH = 100

/** Who is signed in, and what Scribe calls them. */
export function ProfileForm({ person }: { person: Person }) {
  /** Null while nothing is changed. */
  const [text, setText] = useState<string | null>(null)
  const { busy, error, run } = useAction()
  const isChanged = text !== null && text.trim() !== person.name

  async function save(name: string) {
    await changeName(name)
    setText(null)
    toast.success(name.trim() ? "Your name is saved" : "Your name is removed")
  }

  return (
    <form
      method="post"
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (isChanged) void run(() => save(text))
      }}
    >
      <div className="flex items-center gap-3">
        <PersonPicture person={person} className="size-10 text-sm" />
        <p className="min-w-0 text-sm break-all text-muted-foreground">
          {person.email}
        </p>
      </div>
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <FormField
            label="Name"
            name="name"
            autoComplete="name"
            placeholder="Your name"
            required={false}
            maxLength={MAX_NAME_LENGTH}
            value={text ?? person.name}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
        <Button
          type="submit"
          variant="outline"
          size="lg"
          disabled={!isChanged || busy}
        >
          {busy && <Loader2 className="animate-spin" />}
          Save
        </Button>
      </div>
      <FormError>{error}</FormError>
    </form>
  )
}
