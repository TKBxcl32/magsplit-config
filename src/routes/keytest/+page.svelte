<!--
This program is free software: you can redistribute it and/or modify it under
the terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version.
-->

<script lang="ts">
  import { base } from "$app/paths"
  import { ArrowLeftIcon } from "@lucide/svelte"
  import LanguageSwitcher from "$lib/components/language-switcher.svelte"
  import { Button } from "$lib/components/ui/button"
  import { t } from "$lib/i18n/index.svelte"

  type Entry = {
    time: string
    type: string
    code: string
    key: string
    keyCode: number
    location: number
    ime: boolean
  }

  let entries = $state<Entry[]>([])
  const held = $state<Record<string, boolean>>({})

  function onKey(e: KeyboardEvent) {
    // keep the browser from acting on the keys being tested
    if (e.code !== "F5" && !(e.ctrlKey && e.code === "KeyR")) e.preventDefault()
    if (e.type === "keydown") held[e.code || e.key] = true
    else delete held[e.code || e.key]
    entries = [
      {
        time: new Date().toLocaleTimeString(),
        type: e.type === "keydown" ? (e.repeat ? "down (repeat)" : "down") : "up",
        code: e.code || "(none)",
        key: e.key,
        keyCode: e.keyCode,
        location: e.location,
        ime: e.isComposing || e.key === "Process",
      },
      ...entries,
    ].slice(0, 200)
  }
</script>

<svelte:window onkeydown={onKey} onkeyup={onKey} />

<svelte:head>
  <title>Key Test - Mag Split LP</title>
</svelte:head>

<main class="mx-auto max-w-4xl px-6 py-12">
  <div class="flex items-center justify-between">
    <Button href="{base}/" variant="ghost" size="sm">
      <ArrowLeftIcon />
      {t("Back")}
    </Button>
    <LanguageSwitcher />
  </div>
  <h1 class="mt-4 text-3xl font-semibold tracking-tight">{t("Key Test")}</h1>
  <p class="mt-2 text-sm text-muted-foreground">{t("keytest.desc")}</p>
  <p class="mt-2 rounded-md border p-3 text-sm">{t("keytest.jis")}</p>

  <div class="mt-6 flex min-h-12 flex-wrap items-center gap-2 rounded-md border p-3">
    {#each Object.keys(held) as code (code)}
      <span class="rounded bg-primary px-2 py-1 font-mono text-sm text-primary-foreground">{code}</span>
    {:else}
      <span class="text-sm text-muted-foreground">{t("Press any key...")}</span>
    {/each}
  </div>

  <div class="mt-4 flex justify-end">
    <Button size="sm" variant="outline" onclick={() => (entries = [])}>{t("Clear")}</Button>
  </div>

  <table class="mt-2 w-full font-mono text-xs">
    <thead class="text-left text-muted-foreground">
      <tr>
        <th class="py-1">{t("Time")}</th>
        <th>{t("Event")}</th>
        <th>code</th>
        <th>key</th>
        <th>keyCode</th>
        <th>location</th>
        <th>IME</th>
      </tr>
    </thead>
    <tbody>
      {#each entries as e, i (entries.length - i)}
        <tr class="border-t">
          <td class="py-1">{e.time}</td>
          <td>{e.type}</td>
          <td class="font-semibold">{e.code}</td>
          <td>{e.key}</td>
          <td>{e.keyCode}</td>
          <td>{e.location}</td>
          <td>{e.ime ? "✓" : ""}</td>
        </tr>
      {/each}
    </tbody>
  </table>
</main>
