// Next.js replaces "process.env.NEXT_PUBLIC_..." while building, and only where
// the whole name is written out.
const values = () => ({
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  NEXT_PUBLIC_FIREBASE_API_KEY: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
})

/** Only the browser tests set this: the address of a Firebase on this computer. */
export const FIREBASE_EMULATOR = process.env.NEXT_PUBLIC_FIREBASE_EMULATOR

/** A value from the file .env. All of them are public. */
export function setting(name: keyof ReturnType<typeof values>): string {
  const value = values()[name]
  if (!value) {
    throw new Error(`${name} is missing. See .env.example.`)
  }
  return value
}
