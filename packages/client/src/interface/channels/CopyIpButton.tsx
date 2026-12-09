/**
 * e7: small icon button that copies a mesh virtual IP to the clipboard.
 * The tooltip names the address — member rows in the sidebar print the name only, so this
 * is where the IP can still be read. Flashes a check mark (and "已复制") after copying.
 */
import { createSignal, onCleanup } from "solid-js";

import { useLingui } from "@lingui/solid/macro";
import { IconButton, Symbol } from "@revolt/ui";

export function CopyIpButton(props: { ip: string }) {
  const { t } = useLingui();
  const [copied, setCopied] = createSignal(false);
  let timer: number | undefined;
  onCleanup(() => window.clearTimeout(timer));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(props.ip);
      setCopied(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable (permissions / insecure context): nothing to show
    }
  };

  // Same message ids as before ("Copy IP" / "Copied"); the address is appended, not interpolated,
  // so no catalogue entry changes. String content also becomes the button's aria-label.
  const tooltip = () => (copied() ? t`Copied` : t`Copy IP` + " · " + props.ip);

  return (
    <IconButton
      size="xs"
      data-e7-copy-ip={copied() ? "copied" : ""}
      onPress={() => void copy()}
      use:floating={{
        tooltip: {
          placement: "top",
          content: tooltip(),
        },
      }}
    >
      <Symbol size={16}>{copied() ? "check" : "content_copy"}</Symbol>
    </IconButton>
  );
}
