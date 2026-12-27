/** What went wrong, read aloud by screen readers. Shows nothing without an error. */
export function FormError({ children }: { children: string | null }) {
  if (!children) return null
  return (
    <p role="alert" className="text-sm text-destructive">
      {children}
    </p>
  )
}
