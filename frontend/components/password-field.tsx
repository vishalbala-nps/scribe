"use client"

import { Eye, EyeOff } from "lucide-react"
import { useState } from "react"
import { FormField } from "@/components/form-field"

/** A password with a button to show it. */
export function PasswordField(
  props: Omit<React.ComponentProps<typeof FormField>, "label" | "type"> & {
    label?: string
  }
) {
  const [visible, setVisible] = useState(false)
  const Icon = visible ? EyeOff : Eye
  return (
    <FormField
      label="Password"
      name="password"
      type={visible ? "text" : "password"}
      placeholder="••••••••"
      className="pr-10"
      {...props}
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
