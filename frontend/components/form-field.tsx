import { useId } from "react"
import { cn } from "@/lib/utils"

/** A text field with its label. Its children are shown inside, on the right. */
export function FormField({
  label,
  className,
  children,
  ...props
}: { label: string } & Omit<React.ComponentProps<"input">, "id">) {
  const id = useId()
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          required
          className={cn(
            "w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:ring-2 focus:ring-ring focus:outline-none",
            className
          )}
          {...props}
        />
        {children}
      </div>
    </div>
  )
}
