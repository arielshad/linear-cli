/**
 * Sanitizers for text that came from outside the CLI.
 *
 * Linear content — titles, descriptions, comments, attachment names — is
 * written by anyone who can reach the workspace, and the CLI prints it straight
 * to a terminal. Raw control characters in that text let the author repaint the
 * screen to spoof output, retitle the window, or drive OSC sequences such as
 * clipboard writes, so they are stripped as the data enters the CLI.
 */

// C0 controls except tab and newline, plus DEL and the C1 range. Carriage
// return goes too: on its own it returns the cursor to the start of the line,
// which is enough to overwrite text the CLI already printed.
const CONTROL_CHARS_PATTERN = "[\\u0000-\\u0008\\u000b-\\u001f\\u007f-\\u009f]"

/** Remove terminal control characters, keeping tabs and newlines. */
export function stripControlChars(text: string): string {
  return text.replace(new RegExp(CONTROL_CHARS_PATTERN, "g"), "")
}

/** True when the text contains characters `stripControlChars` would remove. */
export function hasControlChars(text: string): boolean {
  return new RegExp(CONTROL_CHARS_PATTERN).test(text)
}

/**
 * Strip control characters from every string in an object graph, in place.
 *
 * Used as a GraphQL response middleware, so it has to mutate rather than copy:
 * the object it receives is the one handed back to the caller.
 */
export function stripControlCharsDeep(value: unknown): void {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const item = value[i]
      if (typeof item === "string") {
        value[i] = stripControlChars(item)
      } else {
        stripControlCharsDeep(item)
      }
    }
    return
  }

  if (value == null || typeof value !== "object") {
    return
  }

  const record = value as Record<string, unknown>
  for (const key of Object.keys(record)) {
    const item = record[key]
    if (typeof item === "string") {
      record[key] = stripControlChars(item)
    } else {
      stripControlCharsDeep(item)
    }
  }
}
