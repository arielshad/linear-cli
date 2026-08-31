import { ClientError, GraphQLClient } from "graphql-request"
import { gray, setColorEnabled } from "@std/fmt/colors"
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

/**
 * Only Linear's own API and loopback addresses may receive the API key.
 *
 * `LINEAR_GRAPHQL_ENDPOINT` exists so the test suite can point the CLI at a
 * mock server, but it is read from the ambient environment, which makes it a
 * way to redirect an authenticated request at an arbitrary host. Loopback stays
 * allowed for tests and local proxies; anything else is refused rather than
 * silently trusted.
 */
export function assertTrustedEndpoint(endpoint: string): string {
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    throw new ValidationError(
      `LINEAR_GRAPHQL_ENDPOINT is not a valid URL: ${endpoint}`,
      {
        suggestion:
          `Unset it to use ${LINEAR_API_ENDPOINT}, or set a full URL such as ${LINEAR_API_ENDPOINT}.`,
      },
    )
  }

  const isLinear = url.hostname === "linear.app" ||
    url.hostname.endsWith(".linear.app")
  if (isLinear) {
    if (url.protocol !== "https:") {
      throw new ValidationError(
        `LINEAR_GRAPHQL_ENDPOINT must use https: ${endpoint}`,
        { suggestion: `Use ${LINEAR_API_ENDPOINT}.` },
      )
    }
    return endpoint
  }

  if (LOOPBACK_HOSTNAMES.has(url.hostname)) {
    return endpoint
  }

  throw new ValidationError(
    `Refusing to send the Linear API key to ${url.host}`,
    {
      suggestion:
        `LINEAR_GRAPHQL_ENDPOINT only accepts linear.app hosts (or loopback for testing). ` +
        `Unset it to use ${LINEAR_API_ENDPOINT}. If you did not set it yourself, check for a .env file in this directory.`,
    },
  )
}

/**
 * Get the GraphQL endpoint URL.
 */
export function getGraphQLEndpoint(): string {
  const override = Deno.env.get("LINEAR_GRAPHQL_ENDPOINT")?.trim()
  if (!override) {
    return LINEAR_API_ENDPOINT
  }
  return assertTrustedEndpoint(override)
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
