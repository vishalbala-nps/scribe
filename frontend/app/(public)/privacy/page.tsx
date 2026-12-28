import type { Metadata } from "next"
import { FullPageLink } from "@/components/full-page-link"
import { TitleBar } from "@/components/titlebar"
import Link from "next/link"

export const metadata: Metadata = { title: "Privacy Policy — Scribe" }

export default function PrivacyPage() {
  return (
    <div className="flex min-h-svh flex-col">
      <TitleBar />

      <main className="flex-1 px-4 py-12">
        <div className="mx-auto max-w-2xl space-y-10">
          <div className="space-y-2">
            <h1 className="text-3xl font-semibold tracking-tight">
              Privacy Policy
            </h1>
            <p className="text-sm text-muted-foreground">
              Last updated: December 28, 2026
            </p>
          </div>

          <section className="space-y-3">
            <h2 className="text-base font-semibold">1. What we collect</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              When you sign in with Google, we collect your name, email address
              and the address of your profile picture from your Google account.
              When you register with an email, we collect that email, and your
              name if you add one. We store the notes and folders you create. We
              do not collect analytics, tracking data, or any information beyond
              what is necessary to provide the service.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold">2. How we use your data</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Your data is used solely to provide Scribe&apos;s features —
              authenticating you, storing your notes, and syncing them across
              your devices. We do not sell, rent, or share your personal
              information with third parties for marketing purposes.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold">3. Data storage</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Signing in is handled by Firebase Authentication, a service of
              Google. It stores your email address, your name and a protected
              form of your password. Scribe itself never sees your password.
              Your notes are stored in Scribe&apos;s own database. Data is
              encrypted in transit (TLS) and at rest. Text that has not been
              saved yet is also kept in your browser, on your device, until it
              is saved or you sign out. A cookie remembers that somebody is
              signed in, so that Scribe opens your notes right away. It does not
              say who you are.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold">4. Images</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Scribe does not store images. A note can show an image from
              another website by its address. Your browser then loads it
              directly from that website, which can see your IP address. The
              same is true for your profile picture, which comes from Google.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold">5. Third-party services</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              We use Google OAuth for sign-in. By choosing to sign in with
              Google, your authentication is handled by Google and subject to{" "}
              <a
                href="https://policies.google.com/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 transition-colors hover:text-foreground"
              >
                Google&apos;s Privacy Policy
              </a>
              .
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold">6. Data deletion</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              You may delete your account and all associated data at any time
              directly from your account settings. Deletion is immediate and
              permanent — we do not retain your notes or personal information
              after your account is removed.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold">
              7. Changes to this policy
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              We may update this policy from time to time. Changes will be
              posted on this page with an updated date. Continued use of Scribe
              after changes constitutes acceptance of the revised policy.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold">8. Contact</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Questions about this policy? Email us at{" "}
              <a
                href="mailto:vishalbalaprojects@gmail.com"
                className="underline underline-offset-2 transition-colors hover:text-foreground"
              >
                vishalbalaprojects@gmail.com
              </a>
              .
            </p>
          </section>
        </div>
      </main>

      <footer className="border-t border-border px-6 py-4 text-center text-xs text-muted-foreground">
        <FullPageLink
          href="/"
          className="underline underline-offset-2 transition-colors hover:text-foreground"
        >
          Back to Scribe
        </FullPageLink>
        {" · "}
        <Link
          href="/terms"
          className="underline underline-offset-2 transition-colors hover:text-foreground"
        >
          Terms of Service
        </Link>
      </footer>
    </div>
  )
}
