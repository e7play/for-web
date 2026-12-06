import { Show } from "solid-js";

import { Trans } from "@lingui/solid/macro";

import { Text } from "@revolt/ui";

import { useE7Config } from "../../../src/interface/E7Config";

/**
 * "By creating this server / bot, you agree to the Community Guidelines."
 *
 * e7: the guidelines are the instance's own document (GET /e7/config
 * links.legal, set by an admin with "/links set legal <url>"). Upstream linked
 * stoat.chat's; without a configured document the sentence is omitted rather
 * than promising a policy that does not exist. The two Trans strings are kept
 * verbatim so the existing translations still apply.
 */
export function GuidelinesNotice(props: { what: "server" | "bot" }) {
  const { link } = useE7Config();

  return (
    <Show when={link("legal")}>
      {(url) => (
        <Text>
          {props.what === "server" ? (
            <Trans>
              By creating this server, you agree to the{" "}
              <a
                href={url()}
                target="_blank"
                rel="noreferrer"
                data-e7-legal
                style={{
                  color: "var(--md-sys-color-primary)",
                }}
              >
                <Trans>Community Guidelines</Trans>
              </a>
              .
            </Trans>
          ) : (
            <Trans>
              By creating this bot, you agree to the{" "}
              <a
                href={url()}
                target="_blank"
                rel="noreferrer"
                data-e7-legal
                style={{
                  color: "var(--md-sys-color-primary)",
                }}
              >
                <Trans>Community Guidelines</Trans>
              </a>
              .
            </Trans>
          )}
        </Text>
      )}
    </Show>
  );
}
