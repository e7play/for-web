import { Show } from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";
import { Server } from "@stoat/lib";
import { css } from "styled-system/css";

import { useClient } from "@revolt/client";
import { useInstance } from "@revolt/instance";
import { useUser } from "@revolt/markdown/users";
import { useModals } from "@revolt/modal";
import {
  changelogConfigured,
  fetchLatestChangelog,
} from "@revolt/modal/modals/Changelog";
import { Column, Symbol, Text } from "@revolt/ui";

import pkg from "../../../../../../package.json";

import { useE7Config } from "../../../../src/interface/E7Config";

import { SettingsConfiguration } from ".";
import { MeshSettings } from "../../../../src/interface/settings/mesh/MeshSettings";
import { AccountCard, BackCard, UpdateCard } from "./user/_AccountCard";
import Accessibility from "./user/Accessibility";
import { AgplAttribution, LogoutCard } from "./user/_FooterCards";
import { MyAccount } from "./user/Account";
import AdvancedSettings from "./user/Advanced";
import { AppearanceMenu } from "./user/appearance";
import { MyBots, ViewBot } from "./user/bots";
import { Feedback } from "./user/Feedback";
import { LanguageSettings } from "./user/Language";
import Native from "./user/Native";
import Notifications from "./user/notifications/Notifications";
import { EditProfile } from "./user/profile";
import { Sessions } from "./user/Sessions";
import { EditSubscription } from "./user/subscriptions";
import { VoiceSettings } from "./user/voice/VoiceSettings";

const Config: SettingsConfiguration<{ server: Server }> = {
  /**
   * Page titles
   * @param key
   */
  title(ctx, key) {
    if (key.startsWith("bots/")) {
      const user = useUser(key.substring(5));
      return user()!.username;
    }

    return ctx.entries
      .flatMap((category) => category.entries)
      .find((entry) => entry.id === key)?.title as string;
  },

  /**
   * Render the current client settings page
   */
  // we take care of the reactivity ourselves
  /* eslint-disable solid/reactivity */
  /* eslint-disable solid/components-return-once */
  render(props) {
    const id = props.page();
    const client = useClient();

    if (id?.startsWith("bots/")) {
      const bot = client().bots.get(id.substring("bots/".length))!;
      return <ViewBot bot={bot!} />;
    }

    switch (id) {
      case "account":
        return <MyAccount onClose={props.onClose} />;
      case "appearance":
        return <AppearanceMenu />;
      case "advanced":
        return <AdvancedSettings />;
      case "accessibility":
        return <Accessibility />;
      case "profile":
        return <EditProfile />;
      case "sessions":
        return <Sessions />;
      case "bots":
        return <MyBots />;
      case "language":
        return <LanguageSettings />;
      case "feedback":
        return <Feedback />;
      case "subscribe":
        return <EditSubscription />;
      case "native":
        return <Native />;
      case "voice":
        return <VoiceSettings />;
      case "notifications":
        return <Notifications isDesktop={!!window.native} />;
      case "mesh":
        return <MeshSettings />;
      default:
        return null;
    }
  },
  /* eslint-enable solid/reactivity */
  /* eslint-enable solid/components-return-once */

  /**
   * Generate list of categories / entries for client settings
   * @returns List
   */
  list(_, onClose) {
    const { openModal } = useModals();
    const { limits } = useInstance();
    const { t } = useLingui();
    // instance brand + configurable links (GET /e7/config; defaults meanwhile)
    const { brandName, link, operatorName } = useE7Config();
    const donate = () => link("donate");
    const source = () => link("source");

    return {
      context: null!,
      prepend: (
        <Column gap="s">
          <BackCard onClose={onClose} />
          <UpdateCard />
          <AccountCard />
          <div />
        </Column>
      ),
      append: (
        <>
          {/* below the sections, above Log Out: AGPL attribution for the instance */}
          <Column gap="s">
            <AgplAttribution />
            <LogoutCard />
          </Column>
          <Column gap="none">
            <Text class="label">
              <span class={css({ userSelect: "none", fontWeight: "bold" })}>
                <Trans>Version:</Trans>
              </span>{" "}
              <span class={css({ userSelect: "all" })}>{pkg.version}</span>
            </Text>
            <Show when={window.native}>
              <Text class="label" data-e7-desktop-version>
                {/* e7: the shell's own name (desktop/src/e7/brand.ts), else the instance's */}
                {window.native.brand?.name ?? brandName()} for Desktop{" "}
                {window.native.versions.desktop()}
              </Text>
              <Text class="label">
                <span
                  class={css({
                    fontSize: "0.8em",
                    lineHeight: "0.8em",
                    opacity: "0.5",
                  })}
                >
                  {window.native.versions.electron()},{" "}
                  {window.native.versions.node()},{" "}
                  {window.native.versions.chrome()}
                </span>
              </Text>
            </Show>
            {/* e7: legal pages are the instance's own (GET /e7/config
                links.terms / privacy / legal; admin: /links set …); nothing
                configured → no links, never upstream's documents */}
            <Show when={link("terms") || link("privacy") || link("legal")}>
              <Text class="label">
                <span
                  class={css({
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "0.5em",
                    opacity: "0.5",
                    "& a": {
                      color: "inherit",
                      textDecoration: "none",
                      "&:hover": { textDecoration: "underline" },
                    },
                  })}
                >
                  <Show when={link("terms")}>
                    {(url) => (
                      <a
                        href={url()}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-e7-terms
                      >
                        <Trans>Terms</Trans>
                      </a>
                    )}
                  </Show>
                  <Show when={link("privacy")}>
                    {(url) => (
                      <a
                        href={url()}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-e7-privacy
                      >
                        <Trans>Privacy</Trans>
                      </a>
                    )}
                  </Show>
                  <Show when={link("legal")}>
                    {(url) => (
                      <a
                        href={url()}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-e7-legal
                      >
                        <Trans>Guidelines</Trans>
                      </a>
                    )}
                  </Show>
                </span>
              </Text>
            </Show>
          </Column>
        </>
      ),
      entries: [
        {
          title: <Trans>User Settings</Trans>,
          entries: [
            {
              id: "account",
              icon: <></>,
              title: <></>,
              hidden: true,
            },
            {
              id: "profile",
              icon: <Symbol size={20}>account_circle</Symbol>,
              title: <Trans>Profile</Trans>,
            },
            {
              id: "sessions",
              icon: <Symbol size={20}>verified_user</Symbol>,
              title: <Trans>Sessions</Trans>,
            },
          ],
        },
        {
          // the instance's platform name (default "E7 Play")
          title: brandName(),
          entries: [
            {
              id: "bots",
              icon: <Symbol size={20}>smart_toy</Symbol>,
              title: <Trans>My Bots</Trans>,
            },
            {
              id: "feedback",
              icon: <Symbol size={20}>rate_review</Symbol>,
              title: t`Give feedback to ${operatorName()}`,
            },
          ],
        },
        {
          title: <Trans>Subscriptions</Trans>,
          hidden: import.meta.env.PROD,
          entries: [
            {
              id: "subscribe",
              icon: <Symbol size={20}>workspace_premium</Symbol>,
              title: "[premium]",
            },
          ],
        },
        {
          title: <Trans>Client Settings</Trans>,
          entries: [
            // {
            //   id: "audio",
            //   icon: <Symbol size={20}>speaker</Symbol>,
            //   title: t("app.settings.pages.audio.title"),
            //   hidden:
            //     !getController("state").experiments.isEnabled("voice_chat"),
            // },
            {
              id: "voice",
              icon: <Symbol size={20}>mic</Symbol>,
              title: limits().video ? (
                <Trans>Voice & Video</Trans>
              ) : (
                <Trans>Voice</Trans>
              ),
            },
            {
              id: "appearance",
              icon: <Symbol size={20}>palette</Symbol>,
              title: <Trans>Appearance</Trans>,
            },
            {
              id: "accessibility",
              icon: <Symbol size={20}>accessibility</Symbol>,
              title: <Trans>Accessibility</Trans>,
            },
            // {
            //   id: "plugins",
            //   icon: <Symbol size={20}>extension</Symbol>,
            //   title: t("app.settings.pages.plugins.title"),
            //   hidden: !getController("state").experiments.isEnabled("plugins"),
            // },
            {
              id: "notifications",
              icon: <Symbol size={20}>notifications</Symbol>,
              title: <Trans>Notifications</Trans>,
            },
            {
              id: "mesh",
              icon: <Symbol size={20}>lan</Symbol>,
              title: <Trans>Networking</Trans>,
            },
            // {
            //   id: "keybinds",
            //   icon: <Symbol size={20}>keyboard</Symbol>,
            //   title: t("app.settings.pages.keybinds.title"),
            // },
            {
              id: "language",
              icon: <Symbol size={20}>language</Symbol>,
              title: <Trans>Language</Trans>,
            },
            // {
            //   id: "sync",
            //   icon: <Symbol size={20}>sync</Symbol>,
            //   title: t("app.settings.pages.sync.title"),
            // },
            {
              id: "native",
              hidden: !window.native,
              icon: <Symbol size={20}>desktop_windows</Symbol>,
              title: <Trans>Desktop</Trans>,
            },
            // {
            //   id: "experiments",
            //   icon: <Symbol size={20}>science</Symbol>,
            //   title: <Trans>Experiments</Trans>,
            // },
          ],
        },
        {
          entries: [
            {
              // e7: only with a changelog feed of our own (VITE_CHANGELOG_URL);
              // otherwise this would show Stoat's release notes, if anything
              hidden: !changelogConfigured(),
              onClick: async () => {
                const changelog = await fetchLatestChangelog();
                if (!changelog) return;
                openModal({ type: "changelog", changelog });
              },
              icon: <Symbol size={20}>campaign</Symbol>,
              title: <Trans>What's New</Trans>,
            },
            // this instance's source (AGPL); upstream would be the wrong place here
            {
              hidden: !source(),
              href: source(),
              icon: <Symbol size={20}>memory</Symbol>,
              title: <Trans>Source Code</Trans>,
            },
            {
              id: "advanced",
              icon: <Symbol size={20}>science</Symbol>,
              title: <Trans>Advanced</Trans>,
            },
            // donation page of the instance operator; no row without a link
            {
              hidden: !donate(),
              href: donate(),
              icon: <Symbol size={20}>coffee</Symbol>,
              title: t`Donate to ${operatorName()}`,
            },
          ],
        },
      ],
    };
  },
};

export default Config;
