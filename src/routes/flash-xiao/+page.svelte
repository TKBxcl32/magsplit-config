<!--
This program is free software: you can redistribute it and/or modify it under
the terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version.
-->

<script lang="ts">
  import { base } from "$app/paths"
  import { ArrowLeftIcon, CpuIcon, RotateCcwIcon, UploadIcon } from "@lucide/svelte"
  import LanguageSwitcher from "$lib/components/language-switcher.svelte"
  import { Button } from "$lib/components/ui/button"
  import { t } from "$lib/i18n/index.svelte"
  import {
    checkNrfImage,
    findNrfBuildInfo,
    nrfDfuFlash,
    SerialDfuLink,
    uf2ToBin,
    XIAO_SERIAL_FILTERS,
    type NrfBuildInfo,
  } from "$lib/dfu/nrf-serial-dfu"
  import type { Side } from "$lib/dfu/firmware"
  import { openKeyboard } from "$lib/keyboard/hmk-keyboard.svelte"
  import { findHalf } from "$lib/keyboard/split-keyboard.svelte"
  import { toast } from "svelte-sonner"

  type Prepared = { image: Uint8Array; info: NrfBuildInfo | null }

  let side = $state<Side>("left")
  let source = $state<"bundled" | "file">(__BUNDLED_FIRMWARE__ ? "bundled" : "file")
  let fileInput = $state<HTMLInputElement | undefined>()
  let prepared = $state<Prepared | null>(null)
  let prepareError = $state<string | null>(null)
  let other = $state<NrfBuildInfo | null>(null)
  let busy = $state(false)
  let phase = $state("")
  let percent = $state(0)
  let logLines = $state<string[]>([])

  const supported = typeof navigator !== "undefined" && "serial" in navigator
  const hidSupported = typeof navigator !== "undefined" && "hid" in navigator
  const sideLabel = $derived({ left: t("Left half"), right: t("Right half") })
  const otherSide = $derived<Side>(side === "left" ? "right" : "left")

  const log = (msg: string) => {
    logLines = [...logLines, `${new Date().toLocaleTimeString()}  ${msg}`]
  }

  async function fetchBundled(s: Side): Promise<Uint8Array> {
    const res = await fetch(`${base}/firmware/magsplit_nrf_${s}.bin`, { cache: "no-store" })
    if (!res.ok) throw new Error(t("Cannot load the bundled firmware ({status})", { status: res.status }))
    return new Uint8Array(await res.arrayBuffer())
  }

  async function loadImage() {
    prepared = null
    prepareError = null
    other = null
    try {
      let image: Uint8Array
      if (source === "bundled") {
        image = await fetchBundled(side)
        other = await fetchBundled(otherSide)
          .then(findNrfBuildInfo)
          .catch(() => null)
      } else {
        const f = fileInput?.files?.[0]
        if (!f) return
        const raw = new Uint8Array(await f.arrayBuffer())
        image = f.name.toLowerCase().endsWith(".uf2") ? uf2ToBin(raw) : raw
      }
      const err = checkNrfImage(image)
      if (err) throw new Error(err)
      prepared = { image, info: findNrfBuildInfo(image) }
    } catch (err) {
      prepareError = String(err)
    }
  }

  $effect(() => {
    void side
    void source
    loadImage()
  })

  const halfMatches = $derived(!prepared?.info || prepared.info.half === side)

  /** Keyboard (WebHID) -> AT32 -> UART -> nRF: reboot the XIAO into its bootloader. */
  async function bootViaKeyboard() {
    busy = true
    let dev: HIDDevice | null = null
    try {
      dev = await findHalf(side).catch(() => null)
      if (!dev) {
        log(t("xiao.bootNoKeyboard", { side: sideLabel[side] }))
        return
      }
      const kb = await openKeyboard(dev)
      if (!(await kb.requestNrfBootloader())) {
        log(t("xiao.bootOldAt32"))
        return
      }
      let acked = false
      for (let i = 0; i < 10 && !acked; i++) {
        await new Promise((r) => setTimeout(r, 100))
        acked = await kb.nrfBootloaderAcked().catch(() => false)
      }
      await kb.commander.clear().catch(() => {})
      if (acked) {
        log(t("xiao.bootOk"))
        toast.success(t("xiao.bootOk"))
      } else {
        log(t("xiao.bootNoAck"))
      }
    } catch (err) {
      log(t("Error: {msg}", { msg: String(err) }))
    } finally {
      await dev?.close().catch(() => {})
      busy = false
    }
  }

  async function flash() {
    if (!prepared) return
    if (!halfMatches) {
      const ok = confirm(t("xiao.mismatch", { fw: prepared.info!.half, side: sideLabel[side] }))
      if (!ok) return
    }
    busy = true
    percent = 0
    phase = ""
    let link: SerialDfuLink | null = null
    try {
      const port = await navigator.serial.requestPort({ filters: XIAO_SERIAL_FILTERS })
      const pi = port.getInfo()
      log(t("Opening serial port (VID {vid} PID {pid})", {
        vid: (pi.usbVendorId ?? 0).toString(16).padStart(4, "0"),
        pid: (pi.usbProductId ?? 0).toString(16).padStart(4, "0"),
      }))
      link = await SerialDfuLink.open(port)
      await nrfDfuFlash(link, prepared.image, {
        log,
        progress: (p, done, total) => {
          phase = { erase: t("Erasing"), write: t("Writing"), activate: t("Activating") }[p]
          percent = Math.round((100 * done) / total)
        },
      })
      phase = t("Done")
      percent = 100
      log(t("xiao.done"))
      toast.success(t("flash.done", { side: sideLabel[side] }))
    } catch (err) {
      const msg = String(err)
      if (/NotFoundError|No port selected/i.test(msg)) {
        log(t("xiao.noPort"))
      } else {
        log(t("Error: {msg}", { msg }))
        if (/No reply/i.test(msg)) log(t("xiao.noReply"))
        toast.error(msg)
        phase = t("Failed")
      }
    } finally {
      await link?.close()
      busy = false
    }
  }
</script>

<svelte:head>
  <title>{t("Flash XIAO")} - Mag Split LP</title>
</svelte:head>

<main class="mx-auto max-w-3xl px-6 py-12">
  <div class="flex items-center justify-between">
    <Button href="{base}/" variant="ghost" size="sm"><ArrowLeftIcon /> {t("Back")}</Button>
    <LanguageSwitcher />
  </div>
  <h1 class="mt-4 text-3xl font-semibold tracking-tight">{t("Flash XIAO")}</h1>
  <p class="mt-2 text-sm text-muted-foreground">{t("xiao.desc")}</p>

  {#if !supported}
    <p class="mt-6 rounded-md border border-destructive p-4 text-destructive">{t("xiao.unsupported")}</p>
  {/if}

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
          {t("Bundled ({file})", { file: `magsplit_nrf_${side}.bin` })}
        </Button>
      {/if}
      <Button variant={source === "file" ? "default" : "outline"} onclick={() => (source = "file")} disabled={busy}>
        {t("Choose a file")}
      </Button>
      {#if source === "file"}
        <input bind:this={fileInput} type="file" accept=".bin,.uf2" class="text-sm" onchange={loadImage} disabled={busy} />
      {/if}
    </div>
    {#if prepareError}
      <p class="text-sm text-destructive">{prepareError}</p>
    {:else if prepared}
      <div class="rounded-md border p-3 font-mono text-xs leading-relaxed">
        <div>{t("Size: {n} bytes", { n: prepared.image.length.toLocaleString() })}</div>
        {#if prepared.info}
          <div>{t("Version: {v}", { v: `v${prepared.info.version} (${prepared.info.built})` })}</div>
          <div class={halfMatches ? "" : "font-bold text-destructive"}>
            {t("Half: {half}", { half: prepared.info.half })}
            {halfMatches ? "✓" : `≠ ${side}`}
          </div>
          <div>{t("Pairing set: {id}", { id: prepared.info.pairId })}</div>
        {:else}
          <div class="text-muted-foreground">{t("(no Mag Split build info)")}</div>
        {/if}
      </div>
      {#if prepared.info && other && other.pairId !== prepared.info.pairId}
        <p class="text-sm text-destructive">{t("xiao.pairMismatch")}</p>
      {/if}
      <p class="text-xs text-muted-foreground">{t("xiao.pairNote")}</p>
    {/if}
  </section>

  <section class="mt-8 space-y-3">
    <h2 class="font-semibold">{t("3. Enter the XIAO bootloader")}</h2>
    <p class="text-sm text-muted-foreground">{t("xiao.bootViaKbDesc", { side: sideLabel[side] })}</p>
    <Button variant="outline" onclick={bootViaKeyboard} disabled={busy || !hidSupported}>
      <RotateCcwIcon /> {t("XIAO to bootloader (via keyboard)")}
    </Button>
    <p class="text-sm text-muted-foreground">{t("xiao.bootDesc", { side: sideLabel[side] })}</p>
  </section>

  <section class="mt-8 space-y-3">
    <h2 class="font-semibold">{t("4. Flash")}</h2>
    <p class="text-sm text-muted-foreground">{t("xiao.flashDesc")}</p>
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
