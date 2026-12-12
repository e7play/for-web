import { Show } from "solid-js";

import { Trans } from "@lingui/solid/macro";

import {
  GIFBOX_SITE_URL,
  gifboxReportUrl,
  gifboxViewUrl,
} from "@revolt/common/lib/gifbox";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

import { ContextMenuButton } from "../ContextMenu";

/**
 * Context menu entries for a Gifbox GIF
 *
 * e7: the web-app links exist only when the instance runs a Gifbox web app
 * (VITE_GIFBOX_SITE_URL); nothing points at gifbox.me any more.
 */
export function GifboxContextMenuItems(props: { id: string }) {
  return (
    <Show when={GIFBOX_SITE_URL}>
      <ContextMenuButton
        icon={<Symbol size={16}>open_in_new</Symbol>}
        onClick={() =>
          window.open(gifboxViewUrl(props.id), "_blank", "noopener")
        }
      >
        <Trans>Open in Gifbox</Trans>
      </ContextMenuButton>
      <ContextMenuButton
        icon={<Symbol size={16}>link</Symbol>}
        onClick={() =>
          navigator.clipboard.writeText(gifboxViewUrl(props.id) ?? "")
        }
      >
        <Trans>Copy link to GIF</Trans>
      </ContextMenuButton>
      <ContextMenuButton
        icon={<Symbol size={16}>report</Symbol>}
        onClick={() =>
          window.open(gifboxReportUrl(props.id), "_blank", "noopener")
        }
        destructive
      >
        <Trans>Report GIF</Trans>
      </ContextMenuButton>
    </Show>
  );
}
