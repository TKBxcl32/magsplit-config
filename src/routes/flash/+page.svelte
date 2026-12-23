<!--
This program is free software: you can redistribute it and/or modify it under
the terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version.
-->

<script lang="ts">
  import { base } from "$app/paths"
  import { ArrowLeftIcon, CpuIcon, RefreshCwIcon, RotateCcwIcon, UploadIcon } from "@lucide/svelte"
  import LanguageSwitcher from "$lib/components/language-switcher.svelte"
  import { Button } from "$lib/components/ui/button"
  import { t } from "$lib/i18n/index.svelte"
  import {
    AT32_DFU_FILTER,
    DfuseDevice,
    flashFirmware,
    type Progress,
  } from "$lib/dfu/dfuse"
  import { prepareImage, SIDE_NAME, type PreparedImage, type Side } from "$lib/dfu/firmware"
  import { openKeyboard } from "$lib/keyboard/hmk-keyboard.svelte"
  import { findHalf, grantedHalf } from "$lib/keyboard/split-keyboard.svelte"
  import {
    compareBuildInfo,
    displayBuildInfo,
    findBuildInfo,
    parseBuildInfo,
    type BuildInfo,
  } from "$lib/dfu/build-info"
  import { displayVersion } from "$lib/utils"
  import { toast } from "svelte-sonner"

  let side = $state<Side>("left")
  let source = $state<"bundled" | "file">(__BUNDLED_FIRMWARE__ ? "bundled" : "file")
  let fileInput = $state<HTMLInputElement | undefined>()
  let prepared = $state<PreparedImage | null>(null)
  let prepareError = $state<string | null>(null)
  let busy = $state(false)
  let phase = $state("")
  let percent = $state(0)
  let logLines = $state<string[]>([])

  const supported =
    typeof navigator !== "undefined" && "usb" in navigator && "hid" in navigator
  const sideLabel = $derived({ left: t("Left half"), right: t("Right half") })

  const log = (msg: string) => {
    logLines = [...logLines, `${new Date().toLocaleTimeString()}  ${msg}`]
  }

  async function loadImage() {
    prepared = null
    prepareError = null
    try {
      let raw: Uint8Array
      if (source === "bundled") {
        const res = await fetch(`${base}/firmware/magsplit_${side}.bin`, { cache: "no-store" })
        if (!res.ok) throw new Error(t("Cannot load the bundled firmware ({status})", { status: res.status }))
        raw = new Uint8Array(await res.arrayBuffer())
      } else {
        const f = fileInput?.files?.[0]
        if (!f) return
        raw = new Uint8Array(await f.arrayBuffer())
      }
      prepared = await prepareImage(raw)
    } catch (err) {
      prepareError = String(err)
    }
  }

  $effect(() => {
    void side
    void source
    loadImage()
  })

  // --- versions: bundled (latest) vs. what the keyboard runs ---------------
  type DeviceVersion =
    | { state: "none" } // not connected / not granted yet
    | { state: "reading" }
    | { state: "error"; message: string }
    | { state: "ok"; hmk: number; info: BuildInfo | null } // info null: older firmware

  let latest = $state<Record<Side, BuildInfo | null | undefined>>({ left: undefined, right: undefined })
  let device = $state<Record<Side, DeviceVersion>>({ left: { state: "none" }, right: { state: "none" } })

  async function loadLatest(s: Side) {
    try {
      const res = await fetch(`${base}/firmware/magsplit_${s}.bin`, { cache: "no-store" })
      latest[s] = res.ok ? findBuildInfo(new Uint8Array(await res.arrayBuffer())) : null
    } catch {
      latest[s] = null
    }
  }

  /** Read the version from the half. `pick`: may open the chooser (needs a click). */
  async function readDevice(s: Side, pick: boolean) {
    if (!supported) return
    const dev = pick ? await findHalf(s).catch(() => null) : await grantedHalf(s)
    if (!dev) {
      if (pick || device[s].state === "reading") device[s] = { state: "none" }
      return
    }
    device[s] = { state: "reading" }
    try {
      const kb = await openKeyboard(dev)
      const raw = await kb.getBuildInfo()
      device[s] = { state: "ok", hmk: kb.version, info: raw ? parseBuildInfo(raw) : null }
      await kb.commander.clear().catch(() => {})
      await dev.close().catch(() => {})
    } catch (err) {
      device[s] = { state: "error", message: String(err) }
    }
  }

  $effect(() => {
    if (!supported) return
    for (const s of ["left", "right"] as const) {
      if (__BUNDLED_FIRMWARE__) loadLatest(s)
      readDevice(s, false)
    }
    const onConnect = () =>
      setTimeout(() => {
        if (!busy) for (const s of ["left", "right"] as const) readDevice(s, false)
      }, 1500)
    navigator.hid.addEventListener("connect", onConnect)
    return () => navigator.hid.removeEventListener("connect", onConnect)
  })

  type Status = "latest" | "update" | "newer" | "unknown"
  function statusOf(s: Side): Status {
    const d = device[s]
    const l = latest[s]
    if (d.state !== "ok" || !l) return "unknown"
    if (!d.info) return "update"
    const c = compareBuildInfo(d.info, l)
    return c < 0 ? "update" : c > 0 ? "newer" : "latest"
  }

  const nameMatches = $derived(prepared?.keyboardName === SIDE_NAME[side])

  async function enterBootloader() {
    busy = true
    try {
      const dev = await findHalf(side)
      if (!dev) return
      const kb = await openKeyboard(dev)
      log(t("Connected to {name}, entering the bootloader", { name: kb.metadata.name }))
      // the board resets into the AT32 ROM bootloader, so a reply may never come
      await Promise.race([kb.bootloader(), new Promise((r) => setTimeout(r, 1500))]).catch(() => {})
      await kb.commander.clear().catch(() => {})
      await dev.close().catch(() => {})
      log(t("flash.inDfu"))
      toast.success(t("Entered DFU mode"))
    } catch (err) {
      log(t("Error: {msg}", { msg: String(err) }))
      toast.error(String(err))
    } finally {
      busy = false
    }
  }

  async function pickDfuDevice() {
    const granted = (await navigator.usb.getDevices()).filter(
      (d) => d.vendorId === AT32_DFU_FILTER.vendorId && d.productId === AT32_DFU_FILTER.productId,
    )
    if (granted.length === 1) return granted[0]
    return navigator.usb.requestDevice({ filters: [AT32_DFU_FILTER] })
  }

  async function flash() {
    if (!prepared) return
    if (!nameMatches) {
      const ok = confirm(
        t("flash.mismatch", { fw: prepared.keyboardName ?? t("Unknown"), side: sideLabel[side], name: SIDE_NAME[side] }),
      )
      if (!ok) return
    }
    busy = true
    percent = 0
    let dfu: DfuseDevice | null = null
    try {
      const dev = await pickDfuDevice()
      dfu = await DfuseDevice.open(dev, log)
      const progress: Progress = (p, done, total) => {
        phase = { erase: t("Erasing"), write: t("Writing"), verify: t("Verifying") }[p]
        percent = Math.round((100 * done) / total)
      }
      const { verified } = await flashFirmware(dfu, { image: prepared.image, progress, log })
      phase = t("Done")
      percent = 100
      toast.success(
        t(verified ? "flash.doneVerified" : "flash.done", { side: sideLabel[side] }),
      )
      log(t("Done. The keyboard restarts."))
      const flashed = side
      device[flashed] = { state: "reading" }
      setTimeout(() => readDevice(flashed, false), 4000)
    } catch (err) {
      const msg = String(err)
      log(t("Error: {msg}", { msg }))
      if (/Access denied|SecurityError|Unable to claim/i.test(msg)) {
        log(t("flash.winusb"))
      }
      toast.error(msg)
      phase = t("Failed")
      await dfu?.close()
    } finally {
      busy = false
    }
  }
</script>

<svelte:head>
  <title>{t("Flash Firmware")} - Mag Split LP</title>
</svelte:head>

<main class="mx-auto max-w-3xl px-6 py-12">
  <div class="flex items-center justify-between">
    <Button href="{base}/" variant="ghost" size="sm"><ArrowLeftIcon /> {t("Back")}</Button>
    <LanguageSwitcher />
  </div>
  <h1 class="mt-4 text-3xl font-semibold tracking-tight">{t("Flash Firmware")}</h1>
  <p class="mt-2 text-sm text-muted-foreground">{t("flash.desc")}</p>

  {#if !supported}
    <p class="mt-6 rounded-md border border-destructive p-4 text-destructive">
      {t("flash.unsupported")}
    </p>
  {/if}

  <section class="mt-8 space-y-3">
    <div class="flex items-center justify-between">
      <h2 class="font-semibold">{t("Firmware versions")}</h2>
      <Button
        variant="ghost"
        size="sm"
        disabled={busy || !supported}
        onclick={() => {
          readDevice("left", false)
          readDevice("right", false)
        }}
      >
        <RefreshCwIcon /> {t("Refresh")}
      </Button>
    </div>
    <div class="overflow-hidden rounded-md border text-sm">
      <table class="w-full">
        <thead class="bg-muted/50 text-xs text-muted-foreground">
          <tr>
            <th class="p-2 text-left font-medium"></th>
            <th class="p-2 text-left font-medium">{t("On the keyboard")}</th>
            {#if __BUNDLED_FIRMWARE__}<th class="p-2 text-left font-medium">{t("Latest (bundled)")}</th>{/if}
            <th class="p-2 text-left font-medium"></th>
          </tr>
        </thead>
        <tbody>
          {#each ["left", "right"] as const as s (s)}
            {@const d = device[s]}
            {@const l = latest[s]}
            {@const st = statusOf(s)}
            <tr class="border-t">
              <td class="p-2 font-medium whitespace-nowrap">{sideLabel[s]}</td>
              <td class="p-2 font-mono text-xs">
                {#if d.state === "ok"}
                  {d.info ? displayBuildInfo(d.info) : t("Older than v1.1.0 (no version info)")}
                  <div class="text-muted-foreground">libhmk {displayVersion(d.hmk)}</div>
                {:else if d.state === "reading"}
                  <span class="animate-pulse text-muted-foreground">{t("Reading...")}</span>
                {:else if d.state === "error"}
                  <span class="text-destructive" title={d.message}>{t("Could not read")}</span>
                {:else}
                  <Button variant="outline" size="sm" disabled={busy || !supported} onclick={() => readDevice(s, true)}>
                    {t("Check")}
                  </Button>
                {/if}
              </td>
              {#if __BUNDLED_FIRMWARE__}<td class="p-2 font-mono text-xs">
                {#if l === undefined}
                  <span class="text-muted-foreground">…</span>
                {:else if l}
                  {displayBuildInfo(l)}
                {:else}
                  <span class="text-muted-foreground">{t("(unreadable)")}</span>
                {/if}
              </td>{/if}
              <td class="p-2 text-right whitespace-nowrap">
                {#if st === "latest"}
                  <span class="rounded bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">{t("Up to date")}</span>
                {:else if st === "update"}
                  <span class="rounded bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">{t("Update available")}</span>
                {:else if st === "newer"}
                  <span class="rounded bg-sky-500/15 px-2 py-0.5 text-xs font-medium text-sky-600 dark:text-sky-400">{t("Newer than bundled")}</span>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    {#if __BUNDLED_FIRMWARE__}<p class="text-xs text-muted-foreground">{t("flash.versionNote")}</p>{/if}
  </section>

  <section class="mt-8 space-y-3">
    <h2 class="font-semibold">{t("1. Half to flash")}</h2>
    <div class="flex gap-2">
      {#each ["left", "right"] as const as s (s)}
        <Button variant={side === s ? "default" : "outline"} onclick={() => (side = s)} disabled={busy}>
          {sideLabel[s]}
        </Button>
      {/each}
    </div>
  </section>

  <section class="mt-8 space-y-3">
    <h2 class="font-semibold">{t("2. Firmware")}</h2>
    <div class="flex flex-wrap items-center gap-2">
      {#if __BUNDLED_FIRMWARE__}
        <Button variant={source === "bundled" ? "default" : "outline"} onclick={() => (source = "bundled")} disabled={busy}>
          {t("Bundled ({file})", { file: `magsplit_${side}.bin` })}
        </Button>
      {/if}
      <Button variant={source === "file" ? "default" : "outline"} onclick={() => (source = "file")} disabled={busy}>
        {t("Choose a file")}
      </Button>
      {#if source === "file"}
        <input bind:this={fileInput} type="file" accept=".bin,.dfu" class="text-sm" onchange={loadImage} disabled={busy} />
      {/if}
    </div>
    {#if prepareError}
      <p class="text-sm text-destructive">{prepareError}</p>
    {:else if prepared}
      <div class="rounded-md border p-3 font-mono text-xs leading-relaxed">
        <div>{t("Size: {n} bytes", { n: prepared.image.length.toLocaleString() })}</div>
        <div>
          {t("Version: {v}", { v: prepared.buildInfo ? displayBuildInfo(prepared.buildInfo) : t("(unknown, older than v1.1.0)") })}
        </div>
        <div>SHA-256: {prepared.sha256.slice(0, 16)}…</div>
        <div class={nameMatches ? "" : "font-bold text-destructive"}>
          {t("Keyboard name: {name}", { name: prepared.keyboardName ?? t("(unreadable)") })}
          {nameMatches ? "✓" : `≠ ${SIDE_NAME[side]}`}
        </div>
      </div>
    {/if}
  </section>

  <section class="mt-8 space-y-3">
    <h2 class="font-semibold">{t("3. Enter DFU mode")}</h2>
    <p class="text-sm text-muted-foreground">{t("flash.dfuDesc", { side: sideLabel[side] })}</p>
    <Button variant="outline" onclick={enterBootloader} disabled={busy || !supported}>
      <RotateCcwIcon /> {t("Put the {side} into DFU mode", { side: sideLabel[side] })}
    </Button>
  </section>

  <section class="mt-8 space-y-3">
    <h2 class="font-semibold">{t("4. Flash")}</h2>
    <p class="text-sm text-muted-foreground">{t("flash.flashDesc", { side: sideLabel[side] })}</p>
    <Button onclick={flash} disabled={busy || !prepared || !supported}>
      <UploadIcon /> {t("Flash the {side}", { side: sideLabel[side] })}
    </Button>
    {#if phase}
      <div class="space-y-1">
        <div class="flex justify-between text-sm"><span>{phase}</span><span>{percent}%</span></div>
        <div class="h-2 overflow-hidden rounded bg-muted">
          <div class="h-full bg-primary transition-all" style="width: {percent}%"></div>
        </div>
      </div>
    {/if}
  </section>

  {#if logLines.length}
    <section class="mt-8">
      <h2 class="flex items-center gap-2 font-semibold"><CpuIcon class="size-4" /> {t("Log")}</h2>
      <pre class="mt-2 max-h-64 overflow-auto rounded-md bg-muted p-3 text-xs">{logLines.join("\n")}</pre>
    </section>
  {/if}
</main>
