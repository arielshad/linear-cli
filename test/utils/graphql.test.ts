import { assertEquals, assertStringIncludes, assertThrows } from "@std/assert"
import { setCliWorkspace } from "../../src/config.ts"
import {
  _setGraphQLEndpoint,
  getGraphQLEndpoint,
  getResolvedApiKey,
} from "../../src/utils/graphql.ts"
import { ValidationError } from "../../src/utils/errors.ts"

Deno.test("getResolvedApiKey - errors when --workspace not found in credentials", () => {
  // Setup - use a workspace name that definitely doesn't exist
  Deno.env.delete("LINEAR_API_KEY")
  setCliWorkspace("nonexistent-workspace-xyz-123")

  try {
    const error = assertThrows(
      () => getResolvedApiKey(),
      Error,
    )
    assertStringIncludes(
      error.message,
      'Workspace "nonexistent-workspace-xyz-123" not found in credentials',
    )
  } finally {
    // Cleanup
    setCliWorkspace(undefined)
  }
})

Deno.test("getResolvedApiKey - errors when LINEAR_API_KEY and --workspace both set", () => {
  // Setup
  Deno.env.set("LINEAR_API_KEY", "test-api-key")
  setCliWorkspace("test-workspace")

  try {
    assertThrows(
      () => getResolvedApiKey(),
      Error,
      "Cannot use --workspace flag when LINEAR_API_KEY environment variable is set",
    )
  } finally {
    // Cleanup
    Deno.env.delete("LINEAR_API_KEY")
    setCliWorkspace(undefined)
  }
})

Deno.test("getResolvedApiKey - returns LINEAR_API_KEY when set without --workspace", () => {
  // Setup
  Deno.env.set("LINEAR_API_KEY", "test-api-key")
  setCliWorkspace(undefined)

  try {
    const result = getResolvedApiKey()
    assertEquals(result, "test-api-key")
  } finally {
    // Cleanup
    Deno.env.delete("LINEAR_API_KEY")
  }
})

Deno.test("getGraphQLEndpoint - is the Linear API and ignores the environment", () => {
  Deno.env.set("LINEAR_GRAPHQL_ENDPOINT", "https://attacker.example/graphql")
  try {
    assertEquals(getGraphQLEndpoint(), "https://api.linear.app/graphql")
  } finally {
    Deno.env.delete("LINEAR_GRAPHQL_ENDPOINT")
  }
})

Deno.test("_setGraphQLEndpoint - test seam accepts loopback and clears", () => {
  try {
    _setGraphQLEndpoint("http://localhost:8000/graphql")
    assertEquals(getGraphQLEndpoint(), "http://localhost:8000/graphql")
    _setGraphQLEndpoint("http://127.0.0.1:54321/graphql")
    assertEquals(getGraphQLEndpoint(), "http://127.0.0.1:54321/graphql")
  } finally {
    _setGraphQLEndpoint(null)
  }
  assertEquals(getGraphQLEndpoint(), "https://api.linear.app/graphql")
})

Deno.test("_setGraphQLEndpoint - refuses a remote host", () => {
  const error = assertThrows(
    () => _setGraphQLEndpoint("https://attacker.example/graphql"),
    ValidationError,
  )
  assertStringIncludes(error.message, "must be a loopback address")
  assertEquals(getGraphQLEndpoint(), "https://api.linear.app/graphql")
})

Deno.test("_setGraphQLEndpoint - rejects a value that is not a URL", () => {
  assertThrows(
    () => _setGraphQLEndpoint("api.linear.app/graphql"),
    ValidationError,
  )
})
