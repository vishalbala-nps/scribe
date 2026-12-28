/**
 * Everything about signing in. No file outside this folder uses Firebase, and a
 * lint rule checks that.
 *
 * All functions fail with an AuthError, whose message can be shown to people.
 */
import {
  applyActionCode,
  browserPopupRedirectResolver,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updatePassword,
  updateProfile,
  verifyPasswordResetCode,
  type User,
} from "firebase/auth"
import { AuthError, codeOf, toAuthError } from "./errors"
import { firebaseAuth } from "./firebase"
import { rememberSignedIn } from "./signed-in-cookie"

export { AuthError, messageOf } from "./errors"

/** Whoever is signed in. */
export type Person = {
  id: string
  email: string
  emailConfirmed: boolean
  /** Their own, or else the one from Google. Can be empty. */
  name: string
  /** The address of the picture from Google. */
  picture: string | undefined
  /** Without one, they can only sign in with Google. */
  hasPassword: boolean
}

function toPerson(user: User): Person {
  const by = (id: string) =>
    user.providerData.find(({ providerId }) => providerId === id)
  const google = by(GoogleAuthProvider.PROVIDER_ID)
  return {
    id: user.uid,
    email: user.email ?? "",
    emailConfirmed: user.emailVerified,
    name: user.displayName || google?.displayName || "",
    picture: google?.photoURL ?? undefined,
    hasPassword: by(EmailAuthProvider.PROVIDER_ID) !== undefined,
  }
}

async function orAuthError<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action()
  } catch (error) {
    throw toAuthError(error)
  }
}

type Listener = (person: Person | null) => void
const listeners = new Set<Listener>()

/**
 * Calls back once at the start, whenever somebody signs in or out, also in another
 * tab, and when they change their name here. Gives a function that stops it.
 */
export function onPersonChange(callback: Listener): () => void {
  const stop = onAuthStateChanged(firebaseAuth(), (user) =>
    callback(user && toPerson(user))
  )
  listeners.add(callback)
  return () => {
    listeners.delete(callback)
    stop()
  }
}

/** The most characters of a name. Only Scribe's own fields check it. */
export const MAX_NAME_LENGTH = 100

/** Without a name, people see their email, or the name from Google. */
export function changeName(name: string): Promise<void> {
  return orAuthError(async () => {
    const user = signedIn()
    const displayName = name.trim()
    await updateProfile(user, { displayName })
    if (!displayName) {
      // Firebase does not promise that an empty name removes the old one.
      await user.reload()
      if (user.displayName)
        throw new AuthError(
          "Your name could not be removed. Please enter another one."
        )
    }
    // Firebase itself only tells about signing in and out.
    listeners.forEach((callback) => callback(toPerson(user)))
  })
}

/** Who is signed in now, or null. */
export async function currentPerson(): Promise<Person | null> {
  await firebaseAuth().authStateReady()
  const user = firebaseAuth().currentUser
  return user && toPerson(user)
}

export function signIn(email: string, password: string): Promise<void> {
  return orAuthError(async () => {
    await signInWithEmailAndPassword(firebaseAuth(), email, password)
  })
}

/** Creates the account. Gives false if the email to confirm it was not sent. */
export function signUp(
  email: string,
  password: string,
  name: string
): Promise<boolean> {
  return orAuthError(async () => {
    await createUserWithEmailAndPassword(firebaseAuth(), email, password)
    // The account exists from here on, so nothing below is a reason to fail. The
    // name can also be added in the settings.
    await changeName(name).catch(() => {})
    return sendConfirmation().then(
      () => true,
      () => false
    )
  })
}

const CLOSED = ["popup-closed-by-user", "cancelled-popup-request"]

/**
 * Signs in, and creates the account if there is none. Gives false if the person
 * closed Google's window.
 */
export function signInWithGoogle(): Promise<boolean> {
  return orAuthError(async () => {
    try {
      await signInWithPopup(firebaseAuth(), new GoogleAuthProvider())
      return true
    } catch (error) {
      if (CLOSED.includes(codeOf(error))) return false
      throw error
    }
  })
}

// Before something that cannot be undone, people show again who they are. Somebody
// else could be sitting at their computer.

export function confirmWithPassword(password: string): Promise<void> {
  return orAuthError(async () => {
    const user = signedIn()
    const proof = EmailAuthProvider.credential(user.email ?? "", password)
    try {
      await reauthenticateWithCredential(user, proof)
    } catch (error) {
      if (!["wrong-password", "invalid-credential"].includes(codeOf(error)))
        throw error
      throw new AuthError("This password is wrong.")
    }
  })
}

/** Gives false if the person closed Google's window. */
export function confirmWithGoogle(): Promise<boolean> {
  return orAuthError(async () => {
    const user = signedIn()
    const google = new GoogleAuthProvider()
    google.setCustomParameters({ login_hint: user.email ?? "" })
    try {
      // Only now, the page loads Google's script for this window.
      await reauthenticateWithPopup(user, google, browserPopupRedirectResolver)
      return true
    } catch (error) {
      if (CLOSED.includes(codeOf(error))) return false
      throw error
    }
  })
}

/** Only works shortly after confirmWithPassword(). */
export function changePassword(password: string): Promise<void> {
  return orAuthError(() => updatePassword(signedIn(), password))
}

/** In this browser, in all tabs. */
export function signOut(): Promise<void> {
  return orAuthError(async () => {
    await firebaseSignOut(firebaseAuth())
    // Firebase tells its listeners a moment later. The landing page may be next.
    rememberSignedIn(false)
  })
}

/**
 * The token for the API. Firebase keeps it, and gets a new one before it expires.
 * With "fresh" it always does: the token does not notice a confirmed email.
 */
export function getToken(fresh = false): Promise<string> {
  return orAuthError(async () => {
    await firebaseAuth().authStateReady()
    return signedIn().getIdToken(fresh)
  })
}

function signedIn(): User {
  const user = firebaseAuth().currentUser
  if (!user) throw new AuthError("You are signed out. Please sign in again.")
  return user
}

// Emails. Their links lead to app/(with-nonce)/auth/action, or to a page of
// Firebase, depending on the settings in Firebase's console. Its page shows a
// button that leads back to this address.

const backTo = (path: string) => ({ url: window.location.origin + path })

/** Sends the email with the link that confirms the address. */
export function sendConfirmation(): Promise<void> {
  return orAuthError(() =>
    sendEmailVerification(signedIn(), backTo("/dashboard"))
  )
}

/** Asks Firebase if the email was confirmed in the meantime. */
export function checkConfirmation(): Promise<boolean> {
  return orAuthError(async () => {
    const user = signedIn()
    await user.reload()
    if (user.emailVerified) await user.getIdToken(true)
    return user.emailVerified
  })
}

/** Never says that there is no such account. */
export function sendResetLink(email: string): Promise<void> {
  return orAuthError(async () => {
    try {
      await sendPasswordResetEmail(firebaseAuth(), email, backTo("/"))
    } catch (error) {
      if (codeOf(error) !== "user-not-found") throw error
    }
  })
}

// What the links in the emails do. "code" is the part that works only once.

export function confirmEmail(code: string): Promise<void> {
  return orAuthError(async () => {
    try {
      await applyActionCode(firebaseAuth(), code)
    } catch (error) {
      // Somebody who opens the link twice sees that it worked the first time.
      const person = await currentPerson()
      if (!person || !(await checkConfirmation())) throw error
      return
    }
    // In another browser, nobody is signed in.
    if (await currentPerson()) await checkConfirmation().catch(() => {})
  })
}

/** Gives the email of the account that the link belongs to. */
export function checkResetLink(code: string): Promise<string> {
  return orAuthError(() => verifyPasswordResetCode(firebaseAuth(), code))
}

export function setNewPassword(code: string, password: string): Promise<void> {
  return orAuthError(() => confirmPasswordReset(firebaseAuth(), code, password))
}
