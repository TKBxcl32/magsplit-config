<!--
This program is free software: you can redistribute it and/or modify it under
the terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version.

This program is distributed in the hope that it will be useful, but WITHOUT
ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
FOR A PARTICULAR PURPOSE. See the GNU General Public License for more
details.

You should have received a copy of the GNU General Public License along with
this program. If not, see <https://www.gnu.org/licenses/>.
-->

<script lang="ts">
  import { t } from "$lib/i18n/index.svelte"
  import * as KeyboardEditor from "$lib/components/keyboard-editor"
  import LayerSelect from "$lib/components/layer-select.svelte"
  import { Button } from "$lib/components/ui/button"
  import { Toggle } from "$lib/components/ui/toggle"
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu"
  import { keyboardContext } from "$lib/keyboard"
  import { Keycode } from "$lib/libhmk/keycodes"
  import { ChevronDownIcon, Undo2Icon } from "@lucide/svelte"
  import {
    displayLayoutContext,
    globalStateContext,
    remapStateContext,
  } from "../context.svelte"
  import { remapEditorContext } from "./remap-editor.svelte"
  import { bulkModsContext } from "../combos/bulk-mods.svelte"
  import { HMK_Mod } from "$lib/libhmk/combos"

  const { profile } = $derived(globalStateContext.get())
  const remapState = remapStateContext.get()
  const { layer, keys, history, clipboard } = $derived(remapState)
  const { defaultKeymaps, numLayers } = keyboardContext.get().metadata
  const editor = remapEditorContext.get()
  const bulkMods = bulkModsContext.get()
  const modChoices = [
    { label: "Ctrl", mods: HMK_Mod.LCTRL },
    { label: "Shift", mods: HMK_Mod.LSHIFT },
    { label: "Alt", mods: HMK_Mod.LALT },
    { label: "Win", mods: HMK_Mod.LGUI },
    { label: "Ctrl+Shift", mods: HMK_Mod.LCTRL | HMK_Mod.LSHIFT },
    { label: "Ctrl+Alt", mods: HMK_Mod.LCTRL | HMK_Mod.LALT },
  ]
  const ALL_MODS = 0xff
  const allKeys = $derived(
    displayLayoutContext.get().displayKeys.map(({ key }) => key),
  )
  const otherLayers = $derived(
    [...Array(numLayers).keys()].filter((l) => l !== layer),
  )
</script>

<KeyboardEditor.Menubar>
  <LayerSelect bind:layer={() => layer, (v) => remapState.setLayer(v)} />
  <div class="flex items-center gap-2">
    {#if keys.size > 1}
      <span class="text-sm whitespace-nowrap text-muted-foreground">
        {t("{n} keys selected", { n: keys.size })}
      </span>
    {/if}
    <Toggle
      bind:pressed={remapState.showAdvancedKeys.current}
      size="sm"
      title={t("remap.showAkHint")}
      variant="outline"
    >
      {t("Show Advanced Keys")}
    </Toggle>
    <Button
      disabled={history.length === 0}
      onclick={() => editor.undo()}
      size="sm"
      title={t("Undo") + " (Ctrl+Z)"}
      variant="outline"
    >
      <Undo2Icon />
      {t("Undo")}
    </Button>
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        {#snippet child({ props })}
          <Button size="sm" variant="outline" {...props}>
            {t("Edit")}
            <ChevronDownIcon />
          </Button>
        {/snippet}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" class="w-72">
        <DropdownMenu.Label>{t("Selection")}</DropdownMenu.Label>
        <DropdownMenu.Item
          onSelect={() => allKeys.forEach((k) => remapState.keys.add(k))}
        >
          {t("Select All")}
          <DropdownMenu.Shortcut>Ctrl+A</DropdownMenu.Shortcut>
        </DropdownMenu.Item>
        <DropdownMenu.Item
          disabled={keys.size === 0}
          onSelect={() => remapState.keys.clear()}
        >
          {t("Deselect All")}
          <DropdownMenu.Shortcut>Esc</DropdownMenu.Shortcut>
        </DropdownMenu.Item>
        <DropdownMenu.Item
          disabled={keys.size === 0}
          onSelect={() => editor.clearSelected()}
        >
          {t("Unassign selected keys")}
          <DropdownMenu.Shortcut>Del</DropdownMenu.Shortcut>
        </DropdownMenu.Item>
        <DropdownMenu.Item
          disabled={keys.size === 0}
          onSelect={() => editor.transparentSelected()}
        >
          {t("Make selected keys transparent")}
        </DropdownMenu.Item>
        <DropdownMenu.Sub>
          <DropdownMenu.SubTrigger
            disabled={keys.size === 0 || !bulkMods.supported}
          >
            {t("Add modifier to selected keys")}
          </DropdownMenu.SubTrigger>
          <DropdownMenu.SubContent>
            {#each modChoices as { label, mods } (mods)}
              <DropdownMenu.Item onSelect={() => bulkMods.apply(mods, "add")}>
                {label}
              </DropdownMenu.Item>
            {/each}
          </DropdownMenu.SubContent>
        </DropdownMenu.Sub>
        <DropdownMenu.Sub>
          <DropdownMenu.SubTrigger
            disabled={keys.size === 0 || !bulkMods.supported}
          >
            {t("Remove modifier from selected keys")}
          </DropdownMenu.SubTrigger>
          <DropdownMenu.SubContent>
            <DropdownMenu.Item
              onSelect={() => bulkMods.apply(ALL_MODS, "remove")}
            >
              {t("All modifiers")}
            </DropdownMenu.Item>
            {#each modChoices.slice(0, 4) as { label, mods } (mods)}
              <DropdownMenu.Item
                onSelect={() => bulkMods.apply(mods | (mods << 4), "remove")}
              >
                {label}
              </DropdownMenu.Item>
            {/each}
          </DropdownMenu.SubContent>
        </DropdownMenu.Sub>
        <DropdownMenu.Item
          disabled={keys.size === 0}
          onSelect={() => editor.copySelection()}
        >
          {t("Copy selected keys")}
          <DropdownMenu.Shortcut>Ctrl+C</DropdownMenu.Shortcut>
        </DropdownMenu.Item>
        <DropdownMenu.Item
          disabled={keys.size === 0 || clipboard.length === 0}
          onSelect={() => editor.paste()}
        >
          {t("Paste onto selected keys")}
          <DropdownMenu.Shortcut>Ctrl+V</DropdownMenu.Shortcut>
        </DropdownMenu.Item>

        <DropdownMenu.Separator />
        <DropdownMenu.Label>{t("Layer {n}", { n: layer })}</DropdownMenu.Label>
        <DropdownMenu.Sub>
          <DropdownMenu.SubTrigger>
            {keys.size > 0
              ? t("Copy selected keys to layer")
              : t("Copy this layer to layer")}
          </DropdownMenu.SubTrigger>
          <DropdownMenu.SubContent>
            {#each otherLayers as l (l)}
              <DropdownMenu.Item onSelect={() => editor.copyToLayer(l)}>
                {t("Layer {n}", { n: l })}
              </DropdownMenu.Item>
            {/each}
          </DropdownMenu.SubContent>
        </DropdownMenu.Sub>
        <DropdownMenu.Sub>
          <DropdownMenu.SubTrigger>{t("Swap with layer")}</DropdownMenu.SubTrigger>
          <DropdownMenu.SubContent>
            {#each otherLayers as l (l)}
              <DropdownMenu.Item onSelect={() => editor.swapWithLayer(l)}>
                {t("Layer {n}", { n: l })}
              </DropdownMenu.Item>
            {/each}
          </DropdownMenu.SubContent>
        </DropdownMenu.Sub>
        <DropdownMenu.Item
          onSelect={() => editor.fillLayer(Keycode.KC_TRANSPARENT)}
        >
          {t("Make the whole layer transparent")}
        </DropdownMenu.Item>
        <DropdownMenu.Item
          class="text-destructive"
          onSelect={() => editor.fillLayer(Keycode.KC_NO)}
        >
          {t("Unassign the whole layer")}
        </DropdownMenu.Item>
        <DropdownMenu.Item
          class="text-destructive"
          onSelect={() => editor.setLayer(layer, defaultKeymaps[profile][layer])}
        >
          {t("Reset Current Layer")}
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
    <KeyboardEditor.LayoutDialog />
  </div>
</KeyboardEditor.Menubar>
