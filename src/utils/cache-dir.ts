import { join } from "@std/path"

/**
 * Per-user cache directories for files downloaded from Linear.
 *
 * These files are workspace content — private attachments and images — so they
 * do not belong at a fixed, guessable path in a shared temp directory. On a
 * multi-user host that lets another account read them, plant a file where the
 * cache expects one, or point a symlink at somewhere the CLI then writes. The
 * directories are created 0700 and the files written 0600.
 */
function baseCacheDir(): string {
  if (Deno.build.os === "windows") {
    const localAppData = Deno.env.get("LOCALAPPDATA") ??
      Deno.env.get("APPDATA")
    if (localAppData) return join(localAppData, "linear", "cache")
  } else {
    const xdgCacheHome = Deno.env.get("XDG_CACHE_HOME")
    if (xdgCacheHome) return join(xdgCacheHome, "linear-cli")
    const homeDir = Deno.env.get("HOME")
    if (homeDir) return join(homeDir, ".cache", "linear-cli")
  }

  // No home directory to work with. Fall back to a temp path that is still
  // private to this user rather than a name anyone can predict.
  const tmp = Deno.env.get("TMPDIR") || Deno.env.get("TMP") ||
    Deno.env.get("TEMP") || "/tmp"
  return join(tmp, `linear-cli-${Deno.uid() ?? "cache"}`)
}

export function getImageCacheDir(): string {
  return join(baseCacheDir(), "images")
}

export function getAttachmentCacheDir(): string {
  return join(baseCacheDir(), "attachments")
}

/** Create a cache directory that only the current user can enter. */
export async function ensurePrivateDir(path: string): Promise<void> {
  await Deno.mkdir(path, { recursive: true, mode: 0o700 })
}

/** Write a downloaded file so only the current user can read it. */
export async function writePrivateFile(
  path: string,
  data: Uint8Array,
): Promise<void> {
  await Deno.writeFile(path, data, { mode: 0o600 })
  if (Deno.build.os !== "windows") {
    await Deno.chmod(path, 0o600)
  }
}
