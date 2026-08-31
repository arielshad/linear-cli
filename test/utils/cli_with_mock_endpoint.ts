/**
 * Test-only CLI entry point that talks to a local mock server.
 *
 * The GraphQL endpoint is a constant in the CLI itself — no environment
 * variable can redirect it — so a test that runs the CLI as a subprocess needs
 * an entry point that arms the in-process override before the command runs.
 * This module is that entry point: it is never shipped, and the override only
 * accepts loopback addresses.
 *
 * Usage: deno run --allow-all cli_with_mock_endpoint.ts <args...>
 * with LINEAR_TEST_GRAPHQL_ENDPOINT set to the mock server's endpoint (omit it
 * for cases that never reach the API).
 */

import { _setGraphQLEndpoint } from "../../src/utils/graphql.ts"
import { cli } from "../../src/cli.ts"

// Unset is fine: tests that never reach the API (argument and config errors)
// spawn this entry point without a server. The endpoint then stays the
// production constant, exactly as in main.ts.
const endpoint = Deno.env.get("LINEAR_TEST_GRAPHQL_ENDPOINT")
if (endpoint) {
  _setGraphQLEndpoint(endpoint)
}

await cli.parse(Deno.args)
