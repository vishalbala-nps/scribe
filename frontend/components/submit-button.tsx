import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"

/** The main button of a form. It cannot be pressed again while it is busy. */
export function SubmitButton({
  busy,
  children,
}: {
  busy: boolean
  children: React.ReactNode
}) {
  return (
    <Button type="submit" size="lg" className="w-full" disabled={busy}>
      {busy && <Loader2 className="size-4 animate-spin" />}
      {children}
    </Button>
  )
}
