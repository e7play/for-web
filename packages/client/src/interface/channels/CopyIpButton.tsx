/**
 * e7: small icon button that copies a mesh virtual IP to the clipboard.
 * Flashes a check mark (and "已复制") for a moment after copying.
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

  return (
    <IconButton
      size="xs"
      data-e7-copy-ip={copied() ? "copied" : ""}
      onPress={() => void copy()}
      use:floating={{
        tooltip: {
          placement: "top",
          content: copied() ? t`Copied` : t`Copy IP`,
        },
      }}
    >
      <Symbol size={16}>{copied() ? "check" : "content_copy"}</Symbol>
    </IconButton>
  );
}
