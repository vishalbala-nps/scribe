import { redirect } from "next/navigation"
import { ResetPasswordForm } from "@/components/reset-password-form"
import { hasPassword } from "@/lib/password"
import { createClient } from "@/lib/supabase/server"

export default async function ResetPasswordPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  // The dashboard handles ended sessions and connection problems.
  if (!user) redirect("/dashboard")

  return (
    <div className="flex min-h-svh items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm space-y-6">
        {hasPassword(user) ? (
          <>
            <div className="space-y-1 text-center">
              <h1 className="text-2xl font-semibold tracking-tight">Set new password</h1>
              <p className="text-sm text-muted-foreground">Choose a new password for your account.</p>
            </div>
            <ResetPasswordForm />
          </>
        ) : (
          <div className="space-y-4 text-center">
            <h1 className="text-2xl font-semibold tracking-tight">No password needed</h1>
            <p className="text-sm text-muted-foreground">
              You sign in with Google, so there is no Scribe password to reset.
            </p>
            {/* Not a <Link>: a full page load, for the dashboard's stricter security policy. */}
            <a href="/dashboard" className="text-sm font-medium underline underline-offset-4">
              Go to my notes
            </a>
          </div>
        )}
      </div>
    </div>
  )
}
