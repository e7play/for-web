import { Show, createSignal, onMount } from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";

import { CategoryButton, Checkbox, Column } from "@revolt/ui";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

import { poweredBy, useE7Config } from "../../../../../src/interface/E7Config";

declare type DesktopConfig = {
  firstLaunch: boolean;
  customFrame: boolean;
  minimiseToTray: boolean;
  startMinimisedToTray: boolean;
  spellchecker: boolean;
  hardwareAcceleration: boolean;
  discordRpc: boolean;
  windowState: {
    isMaximised: boolean;
  };
};

declare global {
  interface Window {
    native: {
      versions: {
        node(): string;
        chrome(): string;
        electron(): string;
        desktop(): string;
      };
      minimise(): void;
      maximise(): void;
      close(): void;
      onceScreenPicker(
        onScreenPick: (
          sources: {
            idx: number;
            name: string;
            isFullScreen: boolean;
            image?: string;
          }[],
        ) => void,
      ): void;
      screenPickerCallback(idx: number, audio: boolean): void;
      isWayland?(): Promise<boolean>;
      // e7: attribution handed over by the desktop shell (desktop/src/e7/brand.ts):
      // name, licence, "Powered by Stoat", source URL from E7_SOURCE_URL
      brand?: {
        name: string;
        license: string;
        attribution: string;
        attributionLine: string;
        sourceUrl: string;
        upstreamSourceUrl: string;
        thirdPartyNotice: string;
      };
      // e7: networking sidecar (EasyTier) for rooms
      rooms?: {
        join(bundle: unknown): Promise<unknown>;
        leave(): Promise<unknown>;
        status(): Promise<unknown>;
        ensure(): Promise<{
          ok: boolean;
          version?: string;
          core?: string;
          error?: string;
        }>;
        portCheck(): Promise<{ ssh: boolean; rdp: boolean }>;
        onStatus(callback: (status: unknown) => void): void;
      };
    };

    desktopConfig: {
      // Desktop config can be undefined when the app just starts
      // Fix landing in for-desktop#352 but this undefined asserts handling it.
      get(): DesktopConfig | undefined;
      set(config: Partial<DesktopConfig>): void;
      getAutostart(): Promise<boolean>;
      setAutostart(value: boolean): Promise<boolean>;
    };
  }
}

/**
 * Desktop Configuration Page
 */
export default function Native() {
  const { t } = useLingui();
  // e7: platform name + this instance's source (GET /e7/config)
  const { brandName, link } = useE7Config();
  // ... and what the desktop shell knows about itself (version, attribution)
  const desktop = () => window.native?.brand;
  const sourceUrl = () => link("source") ?? desktop()?.sourceUrl;
  const open = (url: string | undefined) => {
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  };
  const [autostart, setAutostart] = createSignal(false);
  // Type assertion is here because we can be certain the desktop config is
  // defined by time the user gets to the settings page.
  const [config, setConfig] = createSignal(window.desktopConfig.get()!);

  function set(config: Partial<DesktopConfig>) {
    window.desktopConfig.set(config);
    setConfig((conf) => ({ ...conf, ...config }));
  }

  onMount(async () => {
    const value = await window.desktopConfig.getAutostart();
    setAutostart(value);
  });

  async function toggleAutostart() {
    const newValue = !autostart();
    const savedValue = await window.desktopConfig.setAutostart(newValue);
    setAutostart(savedValue);
  }

  const toggles: Partial<Record<keyof DesktopConfig, () => void>> = {
    minimiseToTray: () => set({ minimiseToTray: !config().minimiseToTray }),
    startMinimisedToTray: () =>
      set({ startMinimisedToTray: !config().startMinimisedToTray }),
    customFrame: () => set({ customFrame: !config().customFrame }),
    discordRpc: () => set({ discordRpc: !config().discordRpc }),
    spellchecker: () => set({ spellchecker: !config().spellchecker }),
    hardwareAcceleration: () =>
      set({ hardwareAcceleration: !config().hardwareAcceleration }),
  };

  function CheckboxButton<K extends keyof Omit<DesktopConfig, "windowState">>(
    key: K,
    icon: string,
    label: string,
    description: string,
  ) {
    return (
      <CategoryButton
        action={<Checkbox checked={config()[key]} />}
        onClick={toggles[key]}
        icon={<Symbol>{icon}</Symbol>}
        description={description}
      >
        {label}
      </CategoryButton>
    );
  }

  return (
    <Column gap="lg">
      <CategoryButton.Group>
        <CategoryButton
          action={<Checkbox checked={autostart()} />}
          onClick={toggleAutostart}
          icon={<Symbol>exit_to_app</Symbol>}
          description={t`Launch ${brandName()} when you log into your computer.`}
        >
          <Trans>Start with Computer</Trans>
        </CategoryButton>
        {autostart() &&
          CheckboxButton(
            "startMinimisedToTray",
            "minimize",
            t`Start Minimised to Tray`,
            t`${brandName()} will start in the system tray.`,
          )}
        {CheckboxButton(
          "minimiseToTray",
          "cancel_presentation",
          t`Minimise to Tray`,
          t`Instead of closing, ${brandName()} will hide in your tray.`,
        )}
        {CheckboxButton(
          "customFrame",
          "web_asset",
          t`Custom window frame`,
          t`Let ${brandName()} use its own custom titlebar.`,
        )}
      </CategoryButton.Group>

      <CategoryButton.Group>
        {CheckboxButton(
          "discordRpc",
          "groups_2",
          t`Discord RPC`,
          // e7: off unless the desktop build was given a Discord application
          t`Show ${brandName()} on your Discord profile (needs a Discord application configured by the instance).`,
        )}
        {CheckboxButton(
          "spellchecker",
          "spellcheck",
          t`Spellchecker`,
          t`Show corrections and suggestions as you type.`,
        )}
        {CheckboxButton(
          "hardwareAcceleration",
          "speed",
          t`Hardware Acceleration`,
          t`Use the graphics card to improve performance.`,
        )}
      </CategoryButton.Group>

      {/* e7: the About block — desktop version, AGPL attribution, source */}
      <CategoryButton.Group>
        <CategoryButton
          icon={<Symbol>desktop_windows</Symbol>}
          description={
            <>
              <Trans>Version:</Trans> {window.native.versions.desktop()}
            </>
          }
        >
          {desktop()?.name ?? brandName()} <Trans>for Desktop</Trans>
        </CategoryButton>
        <CategoryButton
          data-e7-attribution
          action="external"
          icon={<Symbol>balance</Symbol>}
          onClick={() => open(poweredBy())}
          description={
            desktop()?.thirdPartyNotice ??
            t`Third-party build, not provided by the Stoat team.`
          }
        >
          {desktop()?.attributionLine ?? t`Powered by Stoat · AGPL-3.0`}
        </CategoryButton>
        <Show when={sourceUrl()}>
          {(url) => (
            <CategoryButton
              data-e7-source
              action="external"
              icon={<Symbol>code</Symbol>}
              onClick={() => open(url())}
              description={url()}
            >
              <Trans>Source Code</Trans>
            </CategoryButton>
          )}
        </Show>
      </CategoryButton.Group>
    </Column>
  );
}
