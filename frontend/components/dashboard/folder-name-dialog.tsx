import { FormError } from "@/components/form-error"
import { FormField } from "@/components/form-field"
import { SubmitButton } from "@/components/submit-button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { MAX_NAME_LENGTH } from "@/lib/data/folders"
import { folderMessage } from "@/lib/folder-messages"
import { ApiError } from "@/lib/api"
import { useAction } from "@/lib/use-action"

/** Asks for the name of a new folder, or for a new name. */
export function FolderNameDialog({
  title,
  description,
  button,
  name: oldName = "",
  onSave,
  onClose,
}: {
  title: string
  description: string
  button: string
  name?: string
  onSave: (name: string) => Promise<void>
  onClose: () => void
}) {
  const { busy, error, setError, run } = useAction()

  function save(name: string) {
    return run(async () => {
      try {
        // The API checks this too. This way, the answer comes at once.
        if (!name) throw new ApiError("name-required")
        if (name.length > MAX_NAME_LENGTH) throw new ApiError("name-too-long")
        if (name !== oldName) await onSave(name)
        onClose()
      } catch (error) {
        setError(folderMessage(error))
      }
    })
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="break-words">
            {description}
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            const name = new FormData(event.currentTarget).get("name")
            void save(String(name).trim())
          }}
        >
          <FormField
            label="Name"
            name="name"
            defaultValue={oldName}
            autoComplete="off"
            autoFocus
            onFocus={(event) => event.target.select()}
          />
          <FormError>{error}</FormError>
          <SubmitButton busy={busy}>{button}</SubmitButton>
        </form>
      </DialogContent>
    </Dialog>
  )
}
