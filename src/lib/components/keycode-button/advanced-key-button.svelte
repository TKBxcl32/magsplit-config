<!--
A key in the Remap tab that has an Advanced Key on the shown layer: a colored
outline and corner tag per type, and what the key does (e.g. tap / hold).
-->
<script lang="ts">
  import { t } from "$lib/i18n/index.svelte"
  import type { AdvancedKeyLabel } from "$lib/configurator/lib/advanced-key-labels"
  import { HMK_AKType } from "$lib/libhmk/advanced-keys"
  import { cn, type WithoutChildren } from "$lib/utils"
  import type { ComponentProps } from "svelte"
  import { KeyButton } from "../key-button"

  const {
    label,
    class: className,
    ...props
  }: WithoutChildren<ComponentProps<typeof KeyButton>> & {
    label: AdvancedKeyLabel
  } = $props()

  const COLORS: Record<number, string> = {
    [HMK_AKType.TAP_HOLD]: "border-violet-500 [--ak:var(--color-violet-500)]",
    [HMK_AKType.TOGGLE]: "border-emerald-500 [--ak:var(--color-emerald-500)]",
    [HMK_AKType.DYNAMIC_KEYSTROKE]: "border-amber-500 [--ak:var(--color-amber-500)]",
    [HMK_AKType.MACRO]: "border-pink-500 [--ak:var(--color-pink-500)]",
    [HMK_AKType.NULL_BIND]: "border-sky-500 [--ak:var(--color-sky-500)]",
  }
  const ROLE: Record<string, string> = { tap: "Tap", hold: "Hold" }

  const title = $derived(
    label.lines
      .map((l) => (l.role ? `${ROLE[l.role] ? t(ROLE[l.role]) : l.role} ${l.text}` : l.text))
      .join(" / "),
  )
</script>

<KeyButton
  class={cn("relative border-2", COLORS[label.type], className)}
  title={title}
  {...props}
>
  <span
    class="absolute top-0 left-0 rounded-br-sm bg-(--ak) px-1 text-[length:0.6em]! leading-tight font-semibold text-white"
  >
    {label.tag}
  </span>
  {#each label.lines as line, i (i)}
    <span class={cn("max-w-full truncate px-0.5", i > 0 && "text-[length:0.65em]! text-muted-foreground")}>
      {#if line.role === "hold"}
        <span class="text-(--ak)">▼</span>
      {:else if line.role === "⇄"}
        <span class="text-(--ak)">⇄</span>
      {/if}
      {line.text}
    </span>
  {/each}
</KeyButton>
