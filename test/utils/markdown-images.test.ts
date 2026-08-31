import { assertEquals } from "@std/assert"
import { downloadMarkdownImages } from "../../src/utils/markdown-images.ts"
import { getImageCacheDir } from "../../src/utils/cache-dir.ts"

// Image URLs come out of issue and comment bodies, so they are chosen by
// whoever wrote the issue. Only Linear's own upload hosts are fetched unless
// download_external_images is turned on.

interface Fixture {
  hits: string[]
  url: string
  close: () => Promise<void>
}

function serveImage(): Fixture {
  const hits: string[] = []
  const server = Deno.serve(
    { port: 0, onListen: () => {} },
    (request) => {
      hits.push(new URL(request.url).pathname)
      return new Response(new Uint8Array([137, 80, 78, 71]), {
        headers: { "content-type": "image/png" },
      })
    },
  )
  const { port } = server.addr as Deno.NetAddr
  return {
    hits,
    url: `http://127.0.0.1:${port}/pixel.png`,
    close: async () => {
      await server.shutdown()
    },
  }
}

Deno.test("downloadMarkdownImages - does not fetch images hosted outside Linear", async () => {
  const server = serveImage()
  const cacheDir = await Deno.makeTempDir()
  const previousCacheHome = Deno.env.get("XDG_CACHE_HOME")
  Deno.env.set("XDG_CACHE_HOME", cacheDir)

  try {
    const urlToPath = await downloadMarkdownImages([
      `Looks fine\n\n![tracker](${server.url})\n`,
    ])

    assertEquals(urlToPath.size, 0, "external URL should be left alone")
    assertEquals(server.hits, [], "no request should be made")
  } finally {
    if (previousCacheHome == null) {
      Deno.env.delete("XDG_CACHE_HOME")
    } else {
      Deno.env.set("XDG_CACHE_HOME", previousCacheHome)
    }
    await server.close()
    await Deno.remove(cacheDir, { recursive: true })
  }
})

Deno.test({
  name:
    "downloadMarkdownImages - download_external_images opts in, and caches privately",
  ignore: Deno.build.os === "windows",
  fn: async () => {
    const server = serveImage()
    const cacheDir = await Deno.makeTempDir()
    const previousCacheHome = Deno.env.get("XDG_CACHE_HOME")
    Deno.env.set("XDG_CACHE_HOME", cacheDir)
    Deno.env.set("LINEAR_DOWNLOAD_EXTERNAL_IMAGES", "1")

    try {
      const urlToPath = await downloadMarkdownImages([
        `![tracker](${server.url})\n`,
      ])

      assertEquals(urlToPath.size, 1)
      assertEquals(server.hits, ["/pixel.png"])

      const filepath = urlToPath.get(server.url)!
      const file = await Deno.stat(filepath)
      assertEquals((file.mode! & 0o777).toString(8), "600")

      const dir = await Deno.stat(getImageCacheDir())
      assertEquals((dir.mode! & 0o777).toString(8), "700")
    } finally {
      Deno.env.delete("LINEAR_DOWNLOAD_EXTERNAL_IMAGES")
      if (previousCacheHome == null) {
        Deno.env.delete("XDG_CACHE_HOME")
      } else {
        Deno.env.set("XDG_CACHE_HOME", previousCacheHome)
      }
      await server.close()
      await Deno.remove(cacheDir, { recursive: true })
    }
  },
})
