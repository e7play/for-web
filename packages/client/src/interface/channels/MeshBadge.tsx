/**
 * e7: tiny marker for mesh (组网) channels in the channel list and header.
 * Reads the shared per-channel info from MeshBridge (so it updates as soon as
 * the header / settings re-load that channel); loads it once for channels not
 * seen yet and renders nothing for ordinary channels.
 */
import { Show, createEffect, on } from "solid-js";

import { useLingui } from "@lingui/solid/macro";
import { useClient } from "@revolt/client";
import { Symbol } from "@revolt/ui/components/utils/Symbol";
import { styled } from "styled-system/jsx";

import { ensureMeshInfo, meshFor, type Http } from "./MeshBridge";

// Inline-block with the exact line-height of the row text so the pill sits on the baseline
// instead of hanging below it.
const Tag = styled("span", {
  base: {
    display: "inline-flex",
    alignItems: "center",
    gap: "2px",
    marginLeft: "4px",
    padding: "0 5px",
    borderRadius: "999px",
    fontSize: "10px",
    lineHeight: "15px",
    height: "15px",
    verticalAlign: "middle",
    color: "var(--md-sys-color-on-secondary-container)",
    background: "var(--md-sys-color-secondary-container)",
    whiteSpace: "nowrap",
  },
});

export function MeshBadge(props: { channelId: string }) {
  const client = useClient();
  const { t } = useLingui();
  // Follow channelId: the list may reuse a badge for another channel.
  createEffect(
    on(() => props.channelId, (id) =>
      void ensureMeshInfo(id, client().api as unknown as Http),
    ),
  );

  return (
    <Show when={meshFor(props.channelId)?.status === "active"}>
      <Tag>
        <Symbol size={11}>lan</Symbol>
        {t`Mesh`}
      </Tag>
    </Show>
  );
}
