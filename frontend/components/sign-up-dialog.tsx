import { FormField } from "@/components/form-field"
import { GoogleButton } from "@/components/google-button"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

/** Only shows the form. M10 makes it work. */
export function SignUpDialog({
  open,
  onClose,
  onSignIn,
}: {
  open: boolean
  onClose: () => void
  onSignIn: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Create an account</DialogTitle>
          <DialogDescription>
            Start capturing your notes today
          </DialogDescription>
        </DialogHeader>

        <GoogleButton />

        {/* "post" keeps the password out of the address if the form is ever sent. */}
        <form method="post" className="space-y-3">
          <FormField
            label="Name"
            name="name"
            type="text"
            autoComplete="name"
            placeholder="Your name"
          />
          <FormField
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
          />
          <FormField
            label="Password"
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="••••••••"
          />
          <FormField
            label="Confirm password"
            name="confirm"
            type="password"
            autoComplete="new-password"
            placeholder="••••••••"
          />
          <Button type="button" size="lg" className="w-full">
            Create account
          </Button>
        </form>

        <p className="text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <button
            type="button"
            onClick={onSignIn}
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            Sign in
          </button>
        </p>
      </DialogContent>
    </Dialog>
  )
}
