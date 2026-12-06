import { Show } from "solid-js";

import { Trans } from "@lingui/solid/macro";
import { styled } from "styled-system/jsx";

import { useClientLifecycle } from "@revolt/client";
import { useModals } from "@revolt/modal";
import { ColouredText, Symbol } from "@revolt/ui";

import { poweredBy, useE7Config } from "../../../../../src/interface/E7Config";

import {
  SidebarButton,
  SidebarButtonContent,
  SidebarButtonTitle,
} from "../_layout/SidebarButton";

/**
 * AGPL attribution at the bottom of the settings sidebar: the upstream project
 * this instance is built on, and where this instance's own source lives.
 * Compact, styled like the version / legal lines below it.
 */
export function AgplAttribution() {
  const { link } = useE7Config();
  const source = () => link("source");

  return (
    <Attribution data-e7-agpl>
      <a href={poweredBy()} target="_blank" rel="noopener noreferrer">
        <Trans>Powered by Stoat</Trans>
      </a>
      <span>
        <Trans>AGPL-3.0 · © Stoat contributors</Trans>
      </span>
      <Show
        when={source()}
        fallback={
          <span>
            <Trans>
              The source code of this instance is available from the instance
              administrator.
            </Trans>
          </span>
        }
      >
        {(url) => (
          <a
            href={url()}
            target="_blank"
            rel="noopener noreferrer"
            data-e7-source
          >
            <Trans>
              Changes made to this instance are also published under AGPL-3.0.
            </Trans>
          </a>
        )}
      </Show>
    </Attribution>
  );
}

/**
 * Log Out, rendered below the attribution (was the last list entry).
 */
export function LogoutCard() {
  const { pop } = useModals();
  const { logout } = useClientLifecycle();

  return (
    <SidebarButton
      data-e7-logout
      onClick={() => {
        pop();
        logout();
      }}
    >
      <SidebarButtonTitle>
        <Symbol size={20} color="var(--md-sys-color-error)">
          logout
        </Symbol>
        <SidebarButtonContent>
          <ColouredText colour="var(--md-sys-color-error)">
            <Trans>Log Out</Trans>
          </ColouredText>
        </SidebarButtonContent>
      </SidebarButtonTitle>
    </SidebarButton>
  );
}

/**
 * Same rhythm as the sidebar buttons (padding, trailing margin, label type),
 * muted like the version line.
 */
const Attribution = styled("div", {
  base: {
    margin: "2px 12px 0 0",
    padding: "6px 8px",
    display: "flex",
    flexDirection: "column",
    gap: "2px",

    fontSize: "12px",
    lineHeight: 1.45,
    userSelect: "none",
    color: "var(--md-sys-color-on-surface-variant)",

    "& a": {
      color: "inherit",
      textDecoration: "none",
      "&:hover": { textDecoration: "underline" },
    },
  },
});
