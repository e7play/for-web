/**
 * e7: 组网 settings page — sidecar status, logs, runtime registry.
 */
import { For, Show, createSignal, onCleanup, onMount } from "solid-js";
import { useClient } from "@revolt/client";
import { Button, Column, Symbol } from "@revolt/ui";
import { styled } from "styled-system/jsx";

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
      const r = await nativeRooms()!.ensure();
      setEnsureResult(r.ok ? "运行时就绪：EasyTier " + r.version + "（" + r.core + "）" : "失败：" + r.error);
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
        组网状态
      </Heading>
      <Show
        when={nativeRooms()}
        fallback={
          <p style={{ color: "var(--md-sys-color-on-surface-variant)" }}>
            当前在浏览器里运行。组网需要桌面端：进入开启了组网的频道时会自动连接。
          </p>
        }
      >
        <p>
          状态：{status()?.state ?? "未知"}
          <Show when={status()?.version}> · EasyTier {status()!.version}</Show>
          <Show when={status()?.virtualIp}> · IP {status()!.virtualIp}</Show>
        </p>
        <Show when={status()?.detail}>
          <p style={{ color: "var(--md-sys-color-error)" }}>{status()!.detail}</p>
        </Show>
        <Button variant="tonal" onPress={refresh}>
          刷新状态
        </Button>
        <Heading>
          <Symbol size={20}>terminal</Symbol>
          sidecar 日志
        </Heading>
        <Log>{status()?.log?.join("\n") ?? "（暂无日志）"}</Log>
      </Show>

      <Show when={nativeRooms()}>
        <Heading>
          <Symbol size={20}>build</Symbol>
          安装 / 检查运行时
        </Heading>
        <Button variant="tonal" isDisabled={ensuring()} onPress={ensure}>
          {ensuring() ? "正在下载/校验…" : "下载并校验运行时"}
        </Button>
        <Show when={ensureResult()}>
          <p>{ensureResult()}</p>
        </Show>
      </Show>

      <Heading>
        <Symbol size={20}>cloud_download</Symbol>
        运行时（服务器登记）
      </Heading>
      <Show when={runtimes()} fallback={<p>加载中…</p>}>
        <p>
          {runtimes()!
            .map((r) => r.name + " · " + r.platform + " · v" + r.version + " · " + r.kind)
            .join("　｜　") || "服务器还没有登记运行时"}
        </p>
      </Show>
      <Heading>
        <Symbol size={20}>router</Symbol>
        中继节点
      </Heading>
      <Show when={nodes()?.length} fallback={<p>还没有上线的节点。</p>}>
        <For each={nodes()}>
          {(n) => (
            <p>
              {n.name} · {n.kind} · {n.region} · {n.health}
              {n.community ? "（社区）" : "（官方）"}
            </p>
          )}
        </For>
      </Show>
      <p style={{ color: "var(--md-sys-color-on-surface-variant)", "font-size": "13px" }}>
        桌面端进入组网频道时会自动下载并校验（sha256）对应平台的运行时；Linux
        首次使用需要确认一次提权（setcap）。
      </p>
    </Column>
  );
}