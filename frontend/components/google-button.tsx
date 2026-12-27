import { GoogleIcon } from "@/components/google-icon"
import { Button } from "@/components/ui/button"

/**
 * The second choice in both dialogs, with a line above it. With Google, signing
 * in and creating an account are the same step.
 */
export function GoogleButton({ onClick }: { onClick: () => void }) {
  return (
    <>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="flex-1 border-t border-border" />
        or
        <span className="flex-1 border-t border-border" />
      </div>
      <Button
        type="button"
        onClick={onClick}
        variant="outline"
        size="lg"
        className="w-full gap-2"
      >
        <GoogleIcon className="size-4" />
        Continue with Google
      </Button>
    </>
  )
}
