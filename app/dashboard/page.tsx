import { AutosaveProvider } from "@/components/autosave-provider"
import { LoadError } from "@/components/load-error"
import { SessionEnded } from "@/components/session-ended"
import { SingleTab } from "@/components/single-tab"
import TitleBar from "@/components/titlebar"
import { UserMenu } from "@/components/user-menu"
import getNotes from "@/lib/getNotes"
import { hasPassword } from "@/lib/password"
import { SidebarProvider } from "@/lib/sidebar-context"
import { createClient } from "@/lib/supabase/server"
import NewDashboard from "./newDashboard"

export default async function DashboardLayout() {
  const supabase = await createClient()
  const { data: { user }, error: userError } = await supabase.auth.getUser()
  const loaded = await getNotes().catch((error: Error) => {
    // Only the reason, never note text.
    console.error(error.message)
    return null
  })

  // 401 and 403: Supabase answered, and does not accept the session any more.
  if (!user && (userError?.name === "AuthSessionMissingError" || userError?.status === 401 || userError?.status === 403)) {
    return <SessionEnded />
  }

  if (!user) {
    return (
      <main className="h-dvh">
        <LoadError />
      </main>
    )
  }

  return (
    <SingleTab key={user.id} userId={user.id}>
      <AutosaveProvider userId={user.id}>
        <SidebarProvider>
          <div className="flex md:h-screen flex-col md:overflow-hidden">
            <TitleBar showSidebarToggle>
              <UserMenu
                email={user.email ?? ""}
                name={user.user_metadata?.full_name ?? ""}
                avatarUrl={user.user_metadata?.avatar_url ?? ""}
                hasPassword={hasPassword(user)}
              />
            </TitleBar>
            <main className="relative h-dvh md:h-auto md:flex-1 md:overflow-hidden">
              {loaded ? (
                <NewDashboard initialNotes={loaded.notes} initialFolders={loaded.folders} />
              ) : (
                <LoadError />
              )}
            </main>
          </div>
        </SidebarProvider>
      </AutosaveProvider>
    </SingleTab>
  )
}
