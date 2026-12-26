// A small in-memory stand-in for the parts of Supabase the website uses.
//
// - Every test creates its own user, and all data, rules and logs belong to one
//   user, so tests can run at the same time.
// - Anything the website asks for that is not supported here gets a 501 and is
//   recorded, and the test fixture then fails the test.
// - Test controls live under /__test__/ and are used through ../fixtures.ts.

import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto"
import http from "node:http"
import { FAKE_SUPABASE_URL, fakeEnv } from "../env.mjs"

/** Users by email. */
const users = new Map()
/** Requests the fake does not support. */
const unsupported = []
let nextId = 1
/** Signs the tokens. Like current Supabase projects, the public key can be fetched. */
const keys = generateKeyPairSync("ec", { namedCurve: "P-256" })
const KEY_ID = randomUUID()
/** The settings Scribe needs in the Supabase dashboard. */
const MIN_PASSWORD_LENGTH = 10
/** Supabase never returns more rows than this in one answer. */
const MAX_ROWS = 1000

const NEW_ROW = {
  Notes: () => ({
    title: "Untitled",
    content: null,
    pinned: false,
    folder: null,
    created_at: new Date().toISOString(),
  }),
  Folders: () => ({ name: "Untitled Folder", parent_id: null }),
}

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function notSupported(what) {
  unsupported.push(what)
  console.error(`Not supported by the fake Supabase: ${what}`)
  return new HttpError(501, `Not supported by the fake Supabase: ${what}`)
}

const base64url = (value) => Buffer.from(JSON.stringify(value)).toString("base64url")

function publicUser(user) {
  return {
    id: user.id,
    aud: "authenticated",
    role: "authenticated",
    email: user.email,
    app_metadata: { provider: user.providers[0], providers: user.providers },
    user_metadata: {},
    identities: user.providers.map((provider) => ({
      id: user.id,
      user_id: user.id,
      identity_id: `${user.id}-${provider}`,
      provider,
    })),
    created_at: user.createdAt,
  }
}

function newSession(user, { recovery = false } = {}) {
  const expiresIn = 3600
  const expiresAt = Math.floor(Date.now() / 1000) + expiresIn
  const unsigned = [
    base64url({ alg: "ES256", typ: "JWT", kid: KEY_ID }),
    base64url({ sub: user.id, exp: expiresAt, role: "authenticated", session_id: randomUUID() }),
  ].join(".")
  const signature = sign("sha256", Buffer.from(unsigned), {
    key: keys.privateKey,
    dsaEncoding: "ieee-p1363",
  })
  const token = `${unsigned}.${signature.toString("base64url")}`
  const refreshToken = randomUUID()
  user.tokens.set(token, { recovery })
  user.refreshTokens.add(refreshToken)
  return {
    access_token: token,
    token_type: "bearer",
    expires_in: expiresIn,
    expires_at: expiresAt,
    refresh_token: refreshToken,
    user: publicUser(user),
  }
}

function newUser({ email, password, providers = ["email"] }) {
  const user = {
    id: randomUUID(),
    email,
    password,
    providers,
    createdAt: new Date().toISOString(),
    tokens: new Map(),
    refreshTokens: new Set(),
    /** The newest link sent by email. */
    link: null,
    Notes: [],
    Folders: [],
    rules: [],
    held: [],
    requests: [],
  }
  users.set(email, user)
  return user
}

function endSessions(user) {
  user.tokens.clear()
  user.refreshTokens.clear()
}

/** "Sends" a link. It only works in the browser that asked for it. */
function sendLink(user, body, { recovery }) {
  user.link = { code: randomUUID(), challenge: body.code_challenge, recovery }
}

const authError = (status, error_code, msg) => ({ status, json: { code: status, error_code, msg } })

function bearerToken(req) {
  return req.headers.authorization?.replace(/^Bearer /, "")
}

function userFromToken(req) {
  const token = bearerToken(req)
  return [...users.values()].find((user) => user.tokens.has(token))
}

function handleAuth(req, url, body) {
  const route = `${req.method} ${url.pathname}`
  const grant = route === "POST /auth/v1/token" ? url.searchParams.get("grant_type") : null
  if (route === "GET /auth/v1/.well-known/jwks.json") {
    const key = keys.publicKey.export({ format: "jwk" })
    return { status: 200, json: { keys: [{ ...key, kid: KEY_ID, alg: "ES256", use: "sig" }] } }
  }
  if (grant === "password") {
    const user = users.get(body.email)
    if (!user || user.password !== body.password) {
      return authError(400, "invalid_credentials", "Invalid login credentials")
    }
    return { status: 200, json: newSession(user) }
  }
  if (grant === "refresh_token") {
    const user = [...users.values()].find((user) => user.refreshTokens.has(body.refresh_token))
    if (!user) return authError(400, "refresh_token_not_found", "Invalid Refresh Token")
    user.refreshTokens.delete(body.refresh_token)
    return { status: 200, json: newSession(user) }
  }
  if (grant === "pkce") {
    const user = [...users.values()].find((user) => user.link?.code === body.auth_code)
    const challenge = createHash("sha256").update(body.code_verifier).digest("base64url")
    if (!user || user.link.challenge !== challenge) {
      return authError(404, "flow_state_not_found", "invalid flow state")
    }
    const { recovery } = user.link
    user.link = null
    return { status: 200, json: newSession(user, { recovery }) }
  }
  if (route === "POST /auth/v1/signup") {
    if (body.password.length < MIN_PASSWORD_LENGTH) return weakPassword()
    const user = newUser(body)
    sendLink(user, body, { recovery: false })
    return { status: 200, json: publicUser(user) }
  }
  if (route === "POST /auth/v1/recover") {
    // The answer does not reveal whether the account exists.
    const user = users.get(body.email)
    if (user) sendLink(user, body, { recovery: true })
    return { status: 200, json: {} }
  }
  if (route === "GET /auth/v1/user" || route === "PUT /auth/v1/user") {
    const user = userFromToken(req)
    if (!user) {
      return authError(403, "session_not_found", "Session from session_id claim in JWT does not exist")
    }
    return req.method === "GET"
      ? { status: 200, json: publicUser(user) }
      : changePassword(user, user.tokens.get(bearerToken(req)), body)
  }
  if (route === "POST /auth/v1/logout") {
    const user = userFromToken(req)
    if (user) endSessions(user)
    return { status: 204 }
  }
  throw notSupported(`${route}${url.search}`)
}

const weakPassword = () =>
  authError(422, "weak_password", `Password should be at least ${MIN_PASSWORD_LENGTH} characters.`)

/** With "Require current password when updating" on. Reset links are exempt. */
function changePassword(user, session, body) {
  if (!body.password) throw notSupported("PUT /auth/v1/user without a password")
  if (body.password.length < MIN_PASSWORD_LENGTH) return weakPassword()
  if (user.password && !session.recovery) {
    if (!body.current_password) {
      return authError(
        400,
        "current_password_required",
        "Current password required when setting new password."
      )
    }
    if (body.current_password !== user.password) {
      return authError(
        400,
        "current_password_mismatch",
        "Current password required when setting new password."
      )
    }
  }
  user.password = body.password
  return { status: 200, json: publicUser(user) }
}

/** Reads the query options the website uses, and refuses all others. */
function parseQuery(table, url) {
  const query = { id: null, after: null, order: null, limit: MAX_ROWS }
  for (const [key, value] of url.searchParams) {
    if (key === "select" && (value === "*" || value === "id")) continue
    if (key === "columns") continue
    const id = value.match(/^eq\.(\d+)$/)
    if (key === "id" && id) {
      query.id = Number(id[1])
      continue
    }
    const after = value.match(/^gt\.(\d+)$/)
    if (key === "id" && after) {
      query.after = Number(after[1])
      continue
    }
    if (key === "limit") {
      query.limit = Math.min(Number(value), MAX_ROWS)
      continue
    }
    const order = value.match(/^(\w+)\.(asc|desc)$/)
    if (key === "order" && order) {
      query.order = { column: order[1], descending: order[2] === "desc" }
      continue
    }
    throw notSupported(`${table} query ${key}=${value}`)
  }
  return query
}

/** Waits for a hold to be released, then applies a failure if one was asked for. */
async function applyRule(user, method, table, id) {
  const index = user.rules.findIndex(
    (rule) =>
      rule.method === method && rule.table === table && (rule.id == null || rule.id === id)
  )
  if (index === -1) return
  const [rule] = user.rules.splice(index, 1)
  if (rule.hold) await new Promise((release) => user.held.push(release))
  if (rule.fail) throw new HttpError(500, "Failure requested by the test")
}

/** Same as the "on delete cascade" links in the real database. */
function deleteFolder(user, id) {
  user.Folders = user.Folders.filter((folder) => folder.id !== id)
  user.Notes = user.Notes.filter((note) => note.folder !== id)
  for (const child of user.Folders.filter((folder) => folder.parent_id === id)) {
    deleteFolder(user, child.id)
  }
}

async function handleTable(req, url, body) {
  const table = url.pathname.slice("/rest/v1/".length)
  if (!(table in NEW_ROW)) throw notSupported(`${req.method} ${url.pathname}`)
  const query = parseQuery(table, url)
  const user = userFromToken(req)
  if (!user) {
    // Signed out, supabase-js sends the public key. Row-level security then
    // hides every row, which is not an error.
    if (bearerToken(req) === fakeEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY && req.method !== "POST") {
      return { status: 200, json: [] }
    }
    return { status: 401, json: { code: "PGRST301", message: "No valid token" } }
  }

  const entry = { method: req.method, table, id: query.id, body, status: null }
  user.requests.push(entry)
  try {
    // The change is made after a hold, so a held save really does land later.
    await applyRule(user, req.method, table, query.id)
    const result = changeTable(req, table, query, user, body)
    entry.status = result.status
    return result
  } catch (error) {
    entry.status = error.status ?? 500
    throw error
  }
}

function changeTable(req, table, query, user, body) {
  const matches = (row) =>
    (query.id === null || row.id === query.id) && (query.after === null || row.id > query.after)
  const wantsRows = req.headers.prefer?.includes("return=representation")

  if (req.method === "GET") {
    const rows = user[table].filter(matches)
    if (query.order) {
      const { column, descending } = query.order
      const compare = (a, b) => (a[column] < b[column] ? -1 : a[column] > b[column] ? 1 : 0)
      rows.sort((a, b) => (descending ? compare(b, a) : compare(a, b)))
    }
    const page = rows.slice(0, query.limit)
    const total = req.headers.prefer?.includes("count=exact") ? rows.length : "*"
    const range = page.length ? `0-${page.length - 1}` : "*"
    return { status: 200, json: page, headers: { "Content-Range": `${range}/${total}` } }
  }

  if (req.method === "POST") {
    if (Array.isArray(body)) throw notSupported(`${table} insert of several rows`)
    const row = addRow(user, table, body)
    const single = req.headers.accept === "application/vnd.pgrst.object+json"
    return { status: 201, json: single ? row : [row] }
  }

  // The website always changes one row at a time. Changing all rows is a bug.
  if (query.id === null) throw notSupported(`${req.method} ${table} without an id`)

  if (req.method === "PATCH") {
    const rows = user[table].filter(matches)
    for (const row of rows) Object.assign(row, body)
    return wantsRows ? { status: 200, json: rows.map(({ id }) => ({ id })) } : { status: 204 }
  }
  if (req.method === "DELETE") {
    if (table === "Folders") deleteFolder(user, query.id)
    else user.Notes = user.Notes.filter((row) => !matches(row))
    return { status: 204 }
  }
  throw notSupported(`${req.method} ${table}`)
}

function addRow(user, table, values) {
  const row = { id: nextId++, user_id: user.id, ...NEW_ROW[table](), ...values }
  user[table].push(row)
  return row
}

function handleControl(req, url, body) {
  const route = `${req.method} ${url.pathname.slice("/__test__/".length)}`
  if (route === "GET health") return { status: 200, json: { ok: true } }
  if (route === "GET unsupported") return { status: 200, json: unsupported }

  if (route === "POST users") {
    return { status: 201, json: publicUser(newUser(body)) }
  }

  const user = users.get(url.searchParams.get("email"))
  if (!user) return { status: 404, json: { message: "Unknown test user" } }
  switch (route) {
    case "GET state":
      return {
        status: 200,
        json: {
          notes: user.Notes,
          folders: user.Folders,
          requests: user.requests,
          held: user.held.length,
          password: user.password,
          code: user.link?.code ?? null,
        },
      }
    case "POST rows":
      return { status: 201, json: body.rows.map((values) => addRow(user, body.table, values)) }
    case "POST delete-note":
      user.Notes = user.Notes.filter((note) => note.id !== body.id)
      return { status: 204 }
    case "POST end-session":
      endSessions(user)
      return { status: 204 }
    case "POST rules":
      user.rules.push(body)
      return { status: 204 }
    case "POST release":
      user.held.splice(0).forEach((release) => release())
      return { status: 204 }
  }
  return { status: 404, json: { message: "Unknown test control" } }
}

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const text = Buffer.concat(chunks).toString("utf8")
  return text ? JSON.parse(text) : null
}

const server = http.createServer(async (req, res) => {
  const headers = {
    "Access-Control-Allow-Origin": req.headers.origin ?? "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": req.headers["access-control-request-headers"] ?? "*",
    "Access-Control-Expose-Headers": "Content-Range",
  }
  let result
  try {
    const url = new URL(req.url, FAKE_SUPABASE_URL)
    const body = await readBody(req)
    if (req.method === "OPTIONS") result = { status: 204 }
    else if (url.pathname.startsWith("/__test__/")) result = handleControl(req, url, body)
    else if (url.pathname.startsWith("/auth/v1/")) result = handleAuth(req, url, body)
    else if (url.pathname.startsWith("/rest/v1/")) result = await handleTable(req, url, body)
    else throw notSupported(`${req.method} ${url.pathname}`)
  } catch (error) {
    if (!(error instanceof HttpError)) console.error(error)
    result = { status: error.status ?? 500, json: { message: error.message } }
  }
  if (result.json !== undefined) headers["Content-Type"] = "application/json"
  Object.assign(headers, result.headers)
  res.writeHead(result.status, headers)
  res.end(result.json === undefined ? undefined : JSON.stringify(result.json))
})

const { hostname, port } = new URL(FAKE_SUPABASE_URL)
server.listen(Number(port), hostname)
