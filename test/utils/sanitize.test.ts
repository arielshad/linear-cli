import { assertEquals } from "@std/assert"
import {
  hasControlChars,
  stripControlChars,
  stripControlCharsDeep,
} from "../../src/utils/sanitize.ts"

// Written as escapes so the literal bytes never end up in this file.
const ESC = "\u001b"
const DEL = "\u007f"
const NEL = "\u0085"
const NUL = "\u0000"

Deno.test("stripControlChars - removes escape sequences from remote text", () => {
  assertEquals(
    stripControlChars(`Ship it${ESC}]0;pwned`),
    "Ship it]0;pwned",
  )
})

Deno.test("stripControlChars - removes carriage returns, NUL and DEL", () => {
  assertEquals(stripControlChars("real\rfake"), "realfake")
  assertEquals(stripControlChars(`a${DEL}b`), "ab")
  assertEquals(stripControlChars(`a${NUL}b`), "ab")
})

Deno.test("stripControlChars - keeps newlines and tabs", () => {
  const markdown = "line one\nline two\n\n- a\tb\n"
  assertEquals(stripControlChars(markdown), markdown)
})

Deno.test("stripControlChars - removes the C1 range", () => {
  assertEquals(stripControlChars(`a${NEL}b`), "ab")
})

Deno.test("stripControlChars - leaves ordinary unicode alone", () => {
  const text = "emoji 🎉 accents café — em dash"
  assertEquals(stripControlChars(text), text)
})

Deno.test("hasControlChars - is not stateful across calls", () => {
  const text = `a${ESC}b`
  assertEquals(hasControlChars(text), true)
  assertEquals(hasControlChars(text), true)
  assertEquals(hasControlChars("clean"), false)
})

Deno.test("stripControlCharsDeep - sanitizes nested objects in place", () => {
  const response = {
    issue: {
      title: `Fix login${ESC}[2J`,
      description: "safe\ntext",
      comments: {
        nodes: [
          { body: `hi${ESC}]52;c;ZXZpbAo=` },
          { body: "no escapes here" },
        ],
      },
      labels: [`bug${ESC}`, "urgent"],
      priority: 2,
      archivedAt: null,
    },
  }

  stripControlCharsDeep(response)

  assertEquals(response.issue.title, "Fix login[2J")
  assertEquals(response.issue.description, "safe\ntext")
  assertEquals(response.issue.comments.nodes[0].body, "hi]52;c;ZXZpbAo=")
  assertEquals(response.issue.comments.nodes[1].body, "no escapes here")
  assertEquals(response.issue.labels, ["bug", "urgent"])
  assertEquals(response.issue.priority, 2)
  assertEquals(response.issue.archivedAt, null)
})

Deno.test("stripControlCharsDeep - tolerates non-objects", () => {
  stripControlCharsDeep(null)
  stripControlCharsDeep(undefined)
  stripControlCharsDeep("a string")
  stripControlCharsDeep(42)
})
