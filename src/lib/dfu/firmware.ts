/*
 * This program is free software: you can redistribute it and/or modify it under
 * the terms of the GNU General Public License as published by the Free Software
 * Foundation, either version 3 of the License, or (at your option) any later
 * version.
 */

import { findBuildInfo, type BuildInfo } from "./build-info"
import { checkVectorTable, stripDfuSuffix } from "./dfuse"

export type Side = "left" | "right"

export const SIDE_NAME: Record<Side, string> = {
  left: "Mag Split LP Left",
  right: "Mag Split LP Right",
}

/**
 * libhmk embeds its keyboard metadata as a gzip stream (scripts/metadata.py).
 * Find it in the image and return the keyboard name, or null.
 */
export async function readImageKeyboardName(
  image: Uint8Array,
): Promise<string | null> {
  for (let i = 0; i + 10 < image.length; i++) {
    // gzip magic + deflate + no flags beyond FNAME..FCOMMENT (python's gzip.compress writes flags 0)
    if (image[i] !== 0x1f || image[i + 1] !== 0x8b || image[i + 2] !== 0x08)
      continue
    const text = await gunzipPrefix(image.subarray(i))
    if (text === null) continue
    const m = text.match(/^\{"name":\s*"([^"]*)"/)
    if (m) return m[1]
  }
  return null
}

async function gunzipPrefix(data: Uint8Array): Promise<string | null> {
  const ds = new DecompressionStream("gzip")
  const writer = ds.writable.getWriter()
  const reader = ds.readable.getReader()
  // feed in small pieces: the decoder errors on the bytes after the gzip member, so
  // the JSON head has to come out before those are reached
  ;(async () => {
    try {
      for (let off = 0; off < Math.min(data.length, 8192); off += 128) {
        await writer.write(data.slice(off, off + 128) as BufferSource)
      }
      await writer.close()
    } catch {
      /* decoder errored or reader cancelled */
    }
  })()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      chunks.push(value)
      total += value.length
      if (total > 64) break // the name is at the very start of the JSON
    }
  } catch {
    // trailing bytes after the gzip member make the stream error after the data
  } finally {
    reader.cancel().catch(() => {})
  }
  if (total === 0) return null
  const buf = new Uint8Array(total)
  let off = 0
  for (const c of chunks) {
    buf.set(c, off)
    off += c.length
  }
  return new TextDecoder().decode(buf)
}

export type PreparedImage = {
  image: Uint8Array
  keyboardName: string | null
  sha256: string
  // null for images built before the version marker existed
  buildInfo: BuildInfo | null
}

/** Strip a DFU suffix, sanity-check the vector table, read the embedded keyboard name. */
export async function prepareImage(raw: Uint8Array): Promise<PreparedImage> {
  const image = stripDfuSuffix(raw)
  const err = checkVectorTable(image)
  if (err) throw new Error(err)
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", image as BufferSource),
  )
  const sha256 = [...digest]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
  return {
    image,
    keyboardName: await readImageKeyboardName(image),
    sha256,
    buildInfo: findBuildInfo(image),
  }
}
