import { assertEquals, assertStringIncludes, assertThrows } from "@std/assert"
import { setCliWorkspace } from "../../src/config.ts"
import {
  assertTrustedEndpoint,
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

Deno.test("assertTrustedEndpoint - accepts Linear's API over https", () => {
  const endpoint = "https://api.linear.app/graphql"
  assertEquals(assertTrustedEndpoint(endpoint), endpoint)
})

Deno.test("assertTrustedEndpoint - accepts loopback so tests can use a mock server", () => {
  for (
    const endpoint of [
      "http://localhost:8000/graphql",
      "http://127.0.0.1:54321/graphql",
    ]
  ) {
    assertEquals(assertTrustedEndpoint(endpoint), endpoint)
  }
})

Deno.test("assertTrustedEndpoint - refuses to send the key to another host", () => {
  const error = assertThrows(
    () => assertTrustedEndpoint("https://linear-app.example.com/graphql"),
    ValidationError,
  )
  assertStringIncludes(error.message, "Refusing to send the Linear API key")
})

Deno.test("assertTrustedEndpoint - refuses a plaintext downgrade for linear.app", () => {
  const error = assertThrows(
    () => assertTrustedEndpoint("http://api.linear.app/graphql"),
    ValidationError,
  )
  assertStringIncludes(error.message, "must use https")
})

Deno.test("assertTrustedEndpoint - rejects a value that is not a URL", () => {
  assertThrows(
    () => assertTrustedEndpoint("api.linear.app/graphql"),
    ValidationError,
  )
})
