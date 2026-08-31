import { ClientError, GraphQLClient } from "graphql-request"
import { gray, setColorEnabled, yellow } from "@std/fmt/colors"
import { getCliWorkspace, getOption } from "../config.ts"
import { getCredentialApiKey } from "../credentials.ts"
import denoConfig from "../../deno.json" with { type: "json" }
import {
  extractGraphQLMessage,
  isDebugMode,
  ValidationError,
} from "./errors.ts"
import { stripControlCharsDeep } from "./sanitize.ts"
import { LINEAR_API_ENDPOINT } from "../const.ts"

export { ClientError }

// Re-export error utilities for backward compatibility
export { isClientError } from "./errors.ts"

/**
 * Logs a GraphQL ClientError formatted for display to the user.
 * @deprecated Use handleError from errors.ts for consistent error handling
 */
export function logClientError(error: ClientError): void {
  const message = extractGraphQLMessage(error)
  console.error(`✗ ${message}\n`)

  // Only show query details in debug mode
  if (isDebugMode()) {
    setColorEnabled(Deno.stderr.isTerminal())

    const rawQuery = error.request?.query
    const query = typeof rawQuery === "string" ? rawQuery.trim() : rawQuery
    const vars = JSON.stringify(error.request?.variables, null, 2)

    console.error(gray(String(query)))
    console.error("")
    console.error(gray(vars))
  }
}

/**
 * Get the resolved API key following the precedence chain:
 * 1. LINEAR_API_KEY env var (conflicts with --workspace)
 * 2. api_key in global config
 * 3. --workspace flag → credentials lookup
 * 4. Project's workspace config → credentials lookup
 * 5. default workspace from credentials file
 */
export function getResolvedApiKey(): string | undefined {
  const cliWorkspace = getCliWorkspace()
  const envApiKey = Deno.env.get("LINEAR_API_KEY")

  // Error if both LINEAR_API_KEY and --workspace are set
  if (envApiKey && cliWorkspace) {
    throw new Error(
      "Cannot use --workspace flag when LINEAR_API_KEY environment variable is set. " +
        "Either unset LINEAR_API_KEY or remove the --workspace flag.",
    )
  }

  // 1: LINEAR_API_KEY env var
  if (envApiKey) {
    return envApiKey
  }

  // 2: api_key in global config (project config may not set it)
  const configApiKey = getOption("api_key")
  if (configApiKey) {
    return configApiKey
  }

  // 3: --workspace flag → credentials lookup
  if (cliWorkspace) {
    const key = getCredentialApiKey(cliWorkspace)
    if (key) return key
    // Explicit --workspace flag must match a configured workspace
    throw new Error(
      `Workspace "${cliWorkspace}" not found in credentials. ` +
        `Run \`linear auth login\` to add it, or \`linear auth list\` to see configured workspaces.`,
    )
  }

  // 4: Project's workspace config → credentials lookup
  const projectWorkspace = getOption("workspace")
  if (projectWorkspace) {
    const key = getCredentialApiKey(projectWorkspace)
    if (key) return key
  }

  // 5: Default workspace from credentials file
  return getCredentialApiKey()
}

const LOOPBACK_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"])

// Test-only endpoint override. The API host is otherwise a constant: it used to
// be settable through LINEAR_GRAPHQL_ENDPOINT so the test suite could point at
// a mock server, but an environment variable that redirects an authenticated
// request is not something a released binary should honor. Tests arm this
// in-process instead (see test/utils/mock_linear_server.ts).
let endpointOverride: string | null = null
let warnedAboutEndpointEnv = false

/**
 * Point the client at a local mock server. Test-only, hence the underscore:
 * nothing in src/ calls this, and only loopback addresses are accepted.
 */
export function _setGraphQLEndpoint(endpoint: string | null): void {
  if (endpoint == null) {
    endpointOverride = null
    return
  }

  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    throw new ValidationError(`Not a valid endpoint URL: ${endpoint}`)
  }
  if (!LOOPBACK_HOSTNAMES.has(url.hostname)) {
    throw new ValidationError(
      `Endpoint override must be a loopback address, got ${url.host}`,
      {
        suggestion:
          "The override exists for local mock servers in tests; it cannot point at a remote host.",
      },
    )
  }
  endpointOverride = endpoint
}

/**
 * Get the GraphQL endpoint URL.
 */
export function getGraphQLEndpoint(): string {
  if (endpointOverride != null) {
    return endpointOverride
  }

  if (Deno.env.get("LINEAR_GRAPHQL_ENDPOINT") && !warnedAboutEndpointEnv) {
    warnedAboutEndpointEnv = true
    console.error(
      yellow(
        `Warning: LINEAR_GRAPHQL_ENDPOINT is no longer honored; using ${LINEAR_API_ENDPOINT}. ` +
          `The API host is fixed so that nothing in the environment can redirect your API key.`,
      ),
    )
  }

  return LINEAR_API_ENDPOINT
}

/**
 * Create a GraphQL client with an explicit API key.
 * Use this when you need to validate a specific key (e.g., during auth login).
 */
export function createGraphQLClient(apiKey: string): GraphQLClient {
  return new GraphQLClient(getGraphQLEndpoint(), {
    headers: {
      Authorization: apiKey,
      "User-Agent": `schpet-linear-cli/${denoConfig.version}`,
    },
    // Workspace content is written by other people and ends up on a terminal,
    // so strip control characters once here rather than at every print site.
    responseMiddleware: (response) => {
      if (response instanceof Error) return
      stripControlCharsDeep(response.data)
    },
  })
}

export function getGraphQLClient(): GraphQLClient {
  const apiKey = getResolvedApiKey()
  if (!apiKey) {
    throw new Error(
      "No API key configured. Set LINEAR_API_KEY, add api_key to your global linear.toml, or run `linear auth login`.",
    )
  }

  return createGraphQLClient(apiKey)
}
