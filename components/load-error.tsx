"use client"

import { Loader2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTransition } from "react"
import { Button } from "@/components/ui/button"

export function LoadError() {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
      <div>
        <p className="font-medium">Your notes could not be loaded</p>
        <p className="mt-1 text-sm text-muted-foreground">
          They have not been deleted. Check your connection and try again.
        </p>
      </div>
      <Button
        variant="outline"
        disabled={isPending}
        onClick={() => startTransition(() => router.refresh())}
      >
        {isPending && <Loader2 className="size-4 animate-spin" />}
        Try again
      </Button>
    </div>
  )
}
