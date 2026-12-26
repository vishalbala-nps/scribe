import { safeNext } from "@/lib/safe-next"
import { createClient } from "@/lib/supabase/server"
import { NextResponse } from "next/server"

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get("code")

  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      return NextResponse.redirect(safeNext(searchParams.get("next"), origin))
    }
  }

  return NextResponse.redirect(`${origin}/?error=auth`)
}
