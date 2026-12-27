import { useId } from "react"

/** A text field with its label. */
export function FormField({
  label,
  ...props
}: { label: string } & Omit<
  React.ComponentProps<"input">,
  "id" | "className"
>) {
  const id = useId()
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        required
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:ring-2 focus:ring-ring focus:outline-none"
        {...props}
      />
    </div>
  )
}
