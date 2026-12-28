import { initializeApp } from "firebase/app"
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  type Auth,
} from "firebase/auth"
import { FIREBASE_EMULATOR, setting } from "@/lib/settings"
import { rememberSignedIn } from "./signed-in-cookie"

let auth: Auth | undefined

/** Firebase, started when it is first needed. Only works in the browser. */
export function firebaseAuth(): Auth {
  if (auth) return auth
  const app = initializeApp({
    apiKey: setting("NEXT_PUBLIC_FIREBASE_API_KEY"),
    authDomain: setting("NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN"),
    projectId: setting("NEXT_PUBLIC_FIREBASE_PROJECT_ID"),
  })
  auth = initializeAuth(app, {
    // Where Firebase remembers the sign-in. The second is for browsers that
    // do not allow the first.
    persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    // Loads a script from Google for the window of "Continue with Google". Only
    // the landing page has that button, so other pages do without the script.
    popupRedirectResolver:
      window.location.pathname === "/"
        ? browserPopupRedirectResolver
        : undefined,
  })
  if (FIREBASE_EMULATOR) {
    connectAuthEmulator(auth, FIREBASE_EMULATOR, { disableWarnings: true })
  }
  // At the start and after every change, also in another tab.
  onAuthStateChanged(auth, (user) => rememberSignedIn(user !== null))
  return auth
}
