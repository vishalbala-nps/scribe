import { FormField } from "@/components/form-field"
import { GoogleIcon } from "@/components/google-icon"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

/** Only shows the form. M10 makes it work. */
export function SignInDialog({
  open,
  onClose,
  onSignUp,
}: {
  open: boolean
  onClose: () => void
  onSignUp: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Sign in</DialogTitle>
          <DialogDescription>Welcome back</DialogDescription>
        </DialogHeader>

        {/* "post" keeps the password out of the address if the form is ever sent. */}
        <form method="post" className="space-y-3">
          <FormField
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
          />
          <div className="space-y-1">
            <FormField
              label="Password"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
            />
            <button
              type="button"
              className="text-xs text-muted-foreground underline-offset-4 hover:underline"
            >
              Forgot password?
            </button>
          </div>
          <Button type="button" size="lg" className="w-full">
            Sign in
          </Button>
        </form>

        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="flex-1 border-t border-border" />
          or
          <span className="flex-1 border-t border-border" />
        </div>

        <Button
          type="button"
          variant="outline"
          size="lg"
          className="w-full gap-2"
        >
          <GoogleIcon className="size-4" />
          Continue with Google
        </Button>

        <p className="text-center text-sm text-muted-foreground">
          Don&apos;t have an account?{" "}
          <button
            type="button"
            onClick={onSignUp}
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            Sign up
          </button>
        </p>
      </DialogContent>
    </Dialog>
  )
}
