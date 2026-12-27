"use client"

import { useSearchParams } from "next/navigation"
import { useEffect, useState } from "react"
import { ConfirmEmail } from "@/components/confirm-email"
import { FullPageLink } from "@/components/full-page-link"
import { MessagePage } from "@/components/message-page"
import { NewPassword } from "@/components/new-password"
import { Button } from "@/components/ui/button"

/**
 * The links in Firebase's emails lead here. The address says what to do ("mode")
 * and has a code that works only once ("oobCode"). Everything else in it is
 * ignored, above all "continueUrl": anybody can write a link with their own.
 */
export default function EmailActionPage() {
  const address = useSearchParams()
  const [mode] = useState(() => address.get("mode"))
  const [code] = useState(() => address.get("oobCode"))

  // Takes the code out of the address, and so out of the history.
  useEffect(() => window.history.replaceState(null, "", "/auth/action"), [])

  if (code && mode === "verifyEmail") return <ConfirmEmail code={code} />
  if (code && mode === "resetPassword") return <NewPassword code={code} />
  return (
    <MessagePage title="This link does not work">
      <p className="text-center text-sm text-muted-foreground">
        Please open the link in the email again.
      </p>
      <Button asChild size="lg" className="w-full">
        <FullPageLink href="/">Go to Scribe</FullPageLink>
      </Button>
    </MessagePage>
  )
}
