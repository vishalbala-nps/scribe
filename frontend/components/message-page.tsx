import { TitleBar } from "@/components/titlebar"

/** A page with one short message or form in the middle. */
export function MessagePage({
  title,
  home,
  children,
}: {
  title: string
  home?: string
  children: React.ReactNode
}) {
  return (
    <div className="flex min-h-svh flex-col">
      <TitleBar home={home} />
      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm space-y-6">
          <h1 className="text-center text-2xl font-semibold tracking-tight">
            {title}
          </h1>
          {children}
        </div>
      </main>
    </div>
  )
}
