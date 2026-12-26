"use client"

import { useEffect, useState } from "react"
import { LoadError } from "@/components/load-error"
import { createClient } from "@/lib/supabase/client"

/**
 * Shown when the session was ended elsewhere, for example by signing out on
 * another device. Its token stays valid for up to an hour, so without removing
 * it here, every page would lead back to the dashboard.
 */
export function SessionEnded() {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let stopped = false
    void createClient()
      .auth.signOut({ scope: "local" })
      .then(({ error }) => {
        if (stopped) return
        if (error) setFailed(true)
        else window.location.replace("/")
      })
    return () => { stopped = true }
  }, [])

  return failed ? <LoadError /> : null
}
