/**
 * e7: tiny marker for mesh (组网) channels in the channel list and header.
 * Looks up the channel's mesh status once; renders nothing for ordinary channels.
 */
import { Show, createSignal, onMount } from "solid-js";
import { useClient } from "@revolt/client";
import { Symbol } from "@revolt/ui/components/utils/Symbol";
import { styled } from "styled-system/jsx";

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
    lineHeight: "14px",
    height: "14px",
    verticalAlign: "text-bottom",
    position: "relative",
    top: "-1px",
    color: "var(--md-sys-color-on-secondary-container)",
    background: "var(--md-sys-color-secondary-container)",
    whiteSpace: "nowrap",
  },
});

// Cache per channel so the list does not refetch on every render.
const known = new Map<string, boolean>();

export function MeshBadge(props: { channelId: string }) {
  const client = useClient();
  const [on, setOn] = createSignal(known.get(props.channelId) ?? false);
  onMount(async () => {
    if (known.has(props.channelId)) return;
    try {
      const info = (await (client().api as unknown as { get: (p: string) => Promise<unknown> }).get(
        "/channels/" + props.channelId + "/mesh",
      )) as { status?: string };
      const active = info?.status === "active";
      known.set(props.channelId, active);
      setOn(active);
    } catch {
      known.set(props.channelId, false);
    }
  });
  return (
    <Show when={on()}>
      <Tag>
        <Symbol size={11}>lan</Symbol>
        组网
      </Tag>
    </Show>
  );
}
