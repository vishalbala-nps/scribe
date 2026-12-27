"use client"

import { Eye, EyeOff } from "lucide-react"
import { useState } from "react"
import { FormField } from "@/components/form-field"

/** A password with a button to show it, so nobody has to type it twice. */
export function PasswordField({
  autoComplete,
}: {
  autoComplete: "current-password" | "new-password"
}) {
  const [visible, setVisible] = useState(false)
  const Icon = visible ? EyeOff : Eye
  return (
    <FormField
      label="Password"
      name="password"
      type={visible ? "text" : "password"}
      autoComplete={autoComplete}
      placeholder="••••••••"
      className="pr-10"
    >
      <button
        type="button"
        aria-label={visible ? "Hide password" : "Show password"}
        onClick={() => setVisible(!visible)}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icon className="size-4" />
      </button>
    </FormField>
  )
}
