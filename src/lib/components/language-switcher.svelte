<script lang="ts">
  import { i18n, t, type Lang } from "$lib/i18n/index.svelte"
  import { LanguagesIcon } from "@lucide/svelte"
  import { buttonVariants } from "./ui/button"
  import * as DropdownMenu from "./ui/dropdown-menu"

  const langs: { value: Lang; label: string }[] = [
    { value: "en", label: "English" },
    { value: "ja", label: "日本語" },
  ]
</script>

<DropdownMenu.Root>
  <DropdownMenu.Trigger class={buttonVariants({ variant: "outline", size: "icon" })}>
    <LanguagesIcon class="h-[1.2rem] w-[1.2rem]" />
    <span class="sr-only">{t("Language")}</span>
  </DropdownMenu.Trigger>
  <DropdownMenu.Content align="end">
    {#each langs as { value, label } (value)}
      <DropdownMenu.Item onclick={() => (i18n.lang = value)}>
        {label}{i18n.lang === value ? " ✓" : ""}
      </DropdownMenu.Item>
    {/each}
  </DropdownMenu.Content>
</DropdownMenu.Root>
