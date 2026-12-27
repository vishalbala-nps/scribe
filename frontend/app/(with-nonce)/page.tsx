"use client"

import {
  Code2,
  FileDown,
  Folder,
  Image as ImageIcon,
  Save,
  Star,
} from "lucide-react"
import { useEffect, useState } from "react"
import { ForgotPasswordDialog } from "@/components/forgot-password-dialog"
import { FullPageLink } from "@/components/full-page-link"
import { SignInDialog } from "@/components/sign-in-dialog"
import { SignUpDialog } from "@/components/sign-up-dialog"
import { TitleBar } from "@/components/titlebar"
import { Button } from "@/components/ui/button"
import { currentPerson } from "@/lib/auth"
import { goTo } from "@/lib/go-to"

const features = [
  {
    icon: Save,
    title: "Auto-saves as you type",
    description:
      "Never lose a thought. Your notes are saved automatically in the background.",
  },
  {
    icon: Star,
    title: "Pin what matters",
    description:
      "Star important notes to keep them pinned at the top of your list.",
  },
  {
    icon: Folder,
    title: "Organize with folders",
    description:
      "Group notes into nested folders. Right-click for quick actions on any note or folder.",
  },
  {
    icon: Code2,
    title: "Rich text & code",
    description:
      "Full markdown editor with headings, lists, tables, blockquotes, and syntax-highlighted code blocks.",
  },
  {
    icon: ImageIcon,
    title: "Images & links",
    description:
      "Embed images by URL and insert inline hyperlinks — all from the toolbar.",
  },
  {
    icon: FileDown,
    title: "Download & import",
    description:
      "Export any note as a .md file or import existing Markdown files as new notes.",
  },
]

export default function LandingPage() {
  const [dialog, setDialog] = useState<"sign-in" | "sign-up" | "forgot" | null>(
    null
  )
  const [email, setEmail] = useState("")

  // Only once at the start. The dialogs leave this page themselves when they are
  // done, for example after the email to confirm the address was sent.
  useEffect(() => {
    void currentPerson().then((person) => person && goTo("/dashboard"))
  }, [])

  return (
    <div className="flex min-h-svh flex-col">
      <TitleBar>
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={() => setDialog("sign-in")}>
            Sign in
          </Button>
          <Button onClick={() => setDialog("sign-up")}>Get started</Button>
        </div>
      </TitleBar>

      <main className="flex flex-1 flex-col">
        {/* Hero */}
        <section className="flex flex-1 flex-col items-center justify-center gap-8 px-4 py-20 text-center">
          <div className="max-w-xl space-y-4">
            <h1 className="text-5xl leading-tight font-semibold tracking-tight sm:text-6xl">
              Your thoughts,{" "}
              <span className="text-muted-foreground">organized.</span>
            </h1>
            <p className="mx-auto max-w-md text-base leading-relaxed text-muted-foreground">
              Scribe is a clean, distraction-free notes app that saves as you
              type. Sign in with Google or email and start writing in seconds.
            </p>
          </div>
          <Button size="lg" onClick={() => setDialog("sign-up")}>
            Get started
          </Button>
        </section>

        {/* Features */}
        <section className="border-t border-border bg-muted/30 px-4 py-16">
          <div className="mx-auto max-w-4xl">
            <p className="mb-10 text-center text-xs font-semibold tracking-widest text-muted-foreground uppercase">
              Everything you need, nothing you don&apos;t
            </p>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {features.map(({ icon: Icon, title, description }) => (
                <div
                  key={title}
                  className="space-y-3 rounded-xl border border-border bg-background p-5"
                >
                  <div className="flex size-9 items-center justify-center rounded-lg bg-muted">
                    <Icon className="size-4 text-foreground" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-medium">{title}</p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="space-y-1 border-t border-border px-6 py-4 text-center text-xs text-muted-foreground">
        <p className="flex items-center justify-center gap-3">
          <FullPageLink
            href="/privacy"
            className="underline underline-offset-2 transition-colors hover:text-foreground"
          >
            Privacy Policy
          </FullPageLink>
          <span>·</span>
          <FullPageLink
            href="/terms"
            className="underline underline-offset-2 transition-colors hover:text-foreground"
          >
            Terms of Service
          </FullPageLink>
        </p>
        <p className="flex items-center justify-center gap-2">
          Built by{" "}
          <a
            href="https://github.com/vishalbala-nps"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 transition-colors hover:text-foreground"
          >
            Vishal Balasubramanian
          </a>
          <span>·</span>
          <a
            href="https://github.com/vishalbala-nps/scribe"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 transition-colors hover:text-foreground"
          >
            <svg className="size-3.5" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61-.546-1.385-1.335-1.755-1.335-1.755-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 21.795 24 17.295 24 12c0-6.63-5.37-12-12-12z" />
            </svg>
            Source
          </a>
        </p>
      </footer>

      <SignInDialog
        open={dialog === "sign-in"}
        onClose={() => setDialog(null)}
        onForgot={(email) => {
          setEmail(email)
          setDialog("forgot")
        }}
        onSignUp={() => setDialog("sign-up")}
      />
      <SignUpDialog
        open={dialog === "sign-up"}
        onClose={() => setDialog(null)}
        onSignIn={() => setDialog("sign-in")}
      />
      <ForgotPasswordDialog
        open={dialog === "forgot"}
        email={email}
        onClose={() => setDialog(null)}
        onSignIn={() => setDialog("sign-in")}
      />
    </div>
  )
}
