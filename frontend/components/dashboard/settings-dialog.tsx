import {
  Download,
  KeyRound,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  Sun,
  Trash2,
} from "lucide-react"
import { useTheme } from "next-themes"
import { type ReactNode, useState } from "react"
import { toast } from "sonner"
import { ChangePasswordDialog } from "@/components/dashboard/change-password-dialog"
import { DeleteAccountDialog } from "@/components/dashboard/delete-account-dialog"
import { ProfileForm } from "@/components/dashboard/profile-form"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { problemOf } from "@/lib/api"
import type { Person } from "@/lib/auth"
import type { Autosave } from "@/lib/autosave/autosave"
import { exportNotes } from "@/lib/data/account"
import { download } from "@/lib/download"
import { cn } from "@/lib/utils"

const THEMES = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
] as const

export function SettingsDialog({
  person,
  autosave,
  onSignOutEverywhere,
  onClose,
}: {
  person: Person
  autosave: Autosave
  onSignOutEverywhere: () => Promise<void>
  onClose: () => void
}) {
  const { theme, setTheme } = useTheme()
  const [page, setPage] = useState<"settings" | "password" | "delete">(
    "settings"
  )
  const [busy, setBusy] = useState<"export" | "sign-out" | null>(null)
  /** Text could not be saved, so it would be missing in the zip. */
  const [isIncomplete, setIsIncomplete] = useState(false)

  if (page === "password") {
    return <ChangePasswordDialog {...{ person, autosave, onClose }} />
  }
  if (page === "delete") {
    return <DeleteAccountDialog {...{ person, autosave, onClose }} />
  }

  async function downloadAll({ anyway = false } = {}) {
    setBusy("export")
    const isComplete = (await autosave.flush()) || anyway
    setIsIncomplete(!isComplete)
    if (isComplete) {
      try {
        download("scribe-notes.zip", await exportNotes())
      } catch (error) {
        toast.error(
          problemOf(error) === "offline"
            ? "The download failed. Check your connection and try again."
            : "The download failed. Please try again."
        )
      }
    }
    setBusy(null)
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-sm"
        // Otherwise the name would be selected, and a stray key would replace it.
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          if (event.currentTarget instanceof HTMLElement)
            event.currentTarget.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription className="sr-only">
            Your profile, the appearance, security and your notes
          </DialogDescription>
        </DialogHeader>

        <Section title="Profile">
          <ProfileForm person={person} />
        </Section>

        <Section title="Appearance">
          <div className="grid grid-cols-3 gap-2">
            {THEMES.map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                aria-pressed={theme === value}
                onClick={() => setTheme(value)}
                className={cn(
                  "flex flex-col items-center gap-1.5 rounded-lg border p-2.5 text-sm transition-colors",
                  theme === value
                    ? "border-selected-bar bg-selected font-medium text-selected-foreground"
                    : "border-border text-muted-foreground hover:bg-muted"
                )}
              >
                <Icon className="size-4" />
                {label}
              </button>
            ))}
          </div>
        </Section>

        <Section title="Security">
          {person.hasPassword ? (
            <Button
              variant="outline"
              className="w-full"
              onClick={() => setPage("password")}
            >
              <KeyRound />
              Change password
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground">
              You sign in with Google, so there is no Scribe password to change.
            </p>
          )}
          <Button
            variant="outline"
            className="w-full"
            disabled={busy !== null}
            onClick={async () => {
              setBusy("sign-out")
              await onSignOutEverywhere()
              setBusy(null)
            }}
          >
            {busy === "sign-out" ? (
              <Loader2 className="animate-spin" />
            ) : (
              <LogOut />
            )}
            Sign out on all devices
          </Button>
        </Section>

        <Section title="Your notes">
          <Button
            variant="outline"
            className="w-full"
            disabled={busy !== null}
            onClick={() => void downloadAll()}
          >
            {busy === "export" ? (
              <Loader2 className="animate-spin" />
            ) : (
              <Download />
            )}
            Download all notes
          </Button>
          {isIncomplete && (
            <div role="alert" className="space-y-2 text-xs text-destructive">
              <p>
                Your latest changes could not be saved, so they would be
                missing.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void downloadAll({ anyway: true })}
              >
                Download anyway
              </Button>
            </div>
          )}
        </Section>

        <Section title="Account">
          <Button
            variant="destructive"
            className="w-full"
            onClick={() => setPage("delete")}
          >
            <Trash2 />
            Delete account
          </Button>
        </Section>
      </DialogContent>
    </Dialog>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium">{title}</h3>
      {children}
    </section>
  )
}
