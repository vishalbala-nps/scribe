import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

/** The frame that both dialogs share: sign in, and create an account. */
export function AuthDialog({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <Dialog open={open} onOpenChange={(open) => !open && onClose()}>
      {/* In the middle, going by the height of the sign-in dialog. The top stays
          in place when the content gets shorter, so no field moves while typing. */}
      <DialogContent className="top-[max(1rem,calc(50%-14.5rem))] translate-y-0 sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}
