/**
 * e7: 组网 settings page — sidecar status, logs, runtime registry.
 */
import { For, Show, createSignal, onCleanup, onMount } from "solid-js";
import { useClient } from "@revolt/client";
import { Button, Column, Symbol } from "@revolt/ui";
import { useLingui } from "@lingui/solid/macro";
import { styled } from "styled-system/jsx";

import { CopyIpButton } from "../../channels/CopyIpButton";
import { stateLabel } from "../../channels/MeshBridge";

type Http = { get: (path: string) => Promise<unknown> };
type RuntimeEntry = { name: string; platform: string; version: string; kind: string };
type NodeRow = { id: string; name: string; kind: string; region: string; community: boolean; health: string };
type SidecarLog = {
  state: string;
  version?: string;
  detail?: string;
  virtualIp?: string;
  log: string[];
};

const Log = styled("pre", {
  base: {
    fontSize: "12px",
    whiteSpace: "pre-wrap",
    wordBreak: "break-all",
    userSelect: "text",
    background: "var(--md-sys-color-surface-container-high)",
    padding: "12px",
    borderRadius: "10px",
    maxHeight: "320px",
    overflow: "auto",
    margin: 0,
  },
});
const Heading = styled("h3", {
  base: { display: "flex", alignItems: "center", gap: "8px", margin: "16px 0 8px", fontSize: "16px", fontWeight: 600 },
});

const nativeRooms = () => window.native?.rooms;

export function MeshSettings() {
  const client = useClient();
  const { t } = useLingui();
  const [status, setStatus] = createSignal<SidecarLog>();
  const [runtimes, setRuntimes] = createSignal<RuntimeEntry[]>();
  const [nodes, setNodes] = createSignal<NodeRow[]>();
  const [ensureResult, setEnsureResult] = createSignal<string>();
  const [ensuring, setEnsuring] = createSignal(false);
  let timer: number | undefined;

  async function refresh() {
    if (nativeRooms()) setStatus((await nativeRooms()!.status()) as SidecarLog);
    try {
      const list = (await (client().api as unknown as Http).get("/e7/runtime/manifest")) as RuntimeEntry[];
      setRuntimes(list);
    } catch {
      setRuntimes([]);
    }
    try {
      const list = (await (client().api as unknown as Http).get("/e7/nodes")) as (NodeRow & { type: string })[];
      setNodes(list.map((n) => ({ ...n, kind: n.type })));
    } catch {
      setNodes([]);
    }
  }
  async function ensure() {
    setEnsuring(true);
    try {
      // EasyTier sidecar → { ok, version, core }; Tailscale → { ok, version, cli }
      const r = (await nativeRooms()!.ensure()) as { ok: boolean; version?: string; core?: string; cli?: string; error?: string };
      setEnsureResult(
        r.ok
          ? t`Runtime ready: ${r.cli ?? "EasyTier"} ${r.version}` + (r.core ? ` (${r.core})` : "")
          : t`Failed: ${r.error}`,
      );
    } finally {
      setEnsuring(false);
    }
  }
  onMount(() => {
    void refresh();
    timer = window.setInterval(() => {
      if (nativeRooms()) void nativeRooms()!.status().then((s) => setStatus(s as SidecarLog));
    }, 5000);
  });
  onCleanup(() => window.clearInterval(timer));

  return (
    <Column gap="lg">
      <Heading>
        <Symbol size={20}>lan</Symbol>
        {t`Mesh network status`}
      </Heading>
      <Show
        when={nativeRooms()}
        fallback={
          <p style={{ color: "var(--md-sys-color-on-surface-variant)" }}>
            {t`You are running in a browser. Mesh networks require the desktop app: trusted mesh channels connect automatically when you enter them; for other channels, join from the channel header.`}
          </p>
        }
      >
        <p style={{ display: "flex", "align-items": "center", gap: "6px", "flex-wrap": "wrap" }}>
          <span>
            {t`Status: ${status() ? stateLabel(status()!.state) : t`Unknown`}`}
            <Show when={status()?.version}>{" · "}EasyTier {status()!.version}</Show>
            <Show when={status()?.virtualIp}>{" · IP "}{status()!.virtualIp}</Show>
          </span>
          <Show when={status()?.virtualIp}>
            <CopyIpButton ip={status()!.virtualIp!} />
          </Show>
        </p>
        <Show when={status()?.detail}>
          <p style={{ color: "var(--md-sys-color-error)" }}>{status()!.detail}</p>
        </Show>
        <Button variant="tonal" onPress={refresh}>
          {t`Refresh status`}
        </Button>
        <Heading>
          <Symbol size={20}>terminal</Symbol>
          {t`Sidecar log`}
        </Heading>
        <Log>{status()?.log?.join("\n") ?? t`(no log yet)`}</Log>
      </Show>

      <Show when={nativeRooms()}>
        <Heading>
          <Symbol size={20}>build</Symbol>
          {t`Install / check runtime`}
        </Heading>
        <Button variant="tonal" isDisabled={ensuring()} onPress={ensure}>
          {ensuring() ? t`Downloading / verifying…` : t`Download and verify runtime`}
        </Button>
        <Show when={ensureResult()}>
          <p>{ensureResult()}</p>
        </Show>
      </Show>

      <Heading>
        <Symbol size={20}>cloud_download</Symbol>
        {t`Runtimes (registered by the server)`}
      </Heading>
      <Show when={runtimes()} fallback={<p>{t`Loading…`}</p>}>
        <p>
          {runtimes()!
            .map((r) => r.name + " · " + r.platform + " · v" + r.version + " · " + r.kind)
            .join("　｜　") || t`The server has not registered any runtime yet`}
        </p>
      </Show>
      <Heading>
        <Symbol size={20}>router</Symbol>
        {t`Relay nodes`}
      </Heading>
      <Show when={nodes()?.length} fallback={<p>{t`No node is online yet.`}</p>}>
        <For each={nodes()}>
          {(n) => (
            <p>
              {n.name} · {n.kind} · {n.region} · {n.health}
              {n.community ? " · " + t`Community` : " · " + t`Official`}
            </p>
          )}
        </For>
      </Show>
      <p style={{ color: "var(--md-sys-color-on-surface-variant)", "font-size": "13px" }}>
        {t`The desktop app downloads the required runtime automatically when you enter a mesh channel; the first time, you will be asked to confirm a permission.`}
      </p>
    </Column>
  );
}