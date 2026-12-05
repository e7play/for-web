/**
 * e7: channel mesh bridge. When a server text channel has networking enabled,
 * the desktop sidecar joins on entry and leaves on exit. Browsers only see the
 * status strip; channels without mesh show an enable button.
 */
import { Show, createSignal, onCleanup, onMount } from "solid-js";
import { useClient } from "@revolt/client";
import { Button, Symbol } from "@revolt/ui";
import { styled } from "styled-system/jsx";

type Http = {
  get: (path: string) => Promise<unknown>;
  put: (path: string, body: unknown) => Promise<unknown>;
};

type MeshInfo = {
  status: string;
  region: string;
  node: { name: string; health: string };
  my_ip?: string;
};

type Sidecar =
  | {
      state: "idle" | "preparing" | "connecting" | "online" | "offline" | "error";
      version?: string;
      detail?: string;
      virtualIp?: string;
    }
  | undefined;

const nativeRooms = () => window.native?.rooms;

const Bar = styled("div", {
  base: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "4px 14px",
    fontSize: "12px",
    color: "var(--md-sys-color-on-surface-variant)",
    background: "var(--md-sys-color-surface-container)",
    borderBottom: "1px solid var(--md-sys-color-outline-variant)",
    flexShrink: 0,
  },
});
const Dot = styled("span", {
  base: {
    display: "inline-block",
    width: "8px",
    height: "8px",
    borderRadius: "50%",
    background: "var(--md-sys-color-outline)",
  },
  variants: {
    state: {
      online: { background: "var(--md-sys-color-primary)" },
      connecting: { background: "#f9a825" },
      offline: { background: "var(--md-sys-color-error)" },
      idle: { background: "var(--md-sys-color-outline)" },
    },
  },
});

const stateLabel = (st: string) =>
  ({ idle: "未连接", preparing: "准备中", connecting: "连接中", online: "在线", offline: "已断开", error: "错误" })[st] ?? st;

export function MeshBridge(props: { channelId: string }) {
  const client = useClient();
  const api = () => client().api as unknown as Http;
  const [mesh, setMesh] = createSignal<MeshInfo>();
  const [st, setSt] = createSignal<Sidecar>();
  const [enabling, setEnabling] = createSignal(false);
  let heartbeat: number | undefined;

  const sendHeartbeat = (state: string, ip?: string) =>
    api()
      .put("/channels/" + props.channelId + "/mesh/heartbeat", { state, virtual_ip: ip })
      .catch(() => {});

  const startSidecar = async () => {
    if (!nativeRooms()) return;
    nativeRooms()!.onStatus((s) => {
      const sc: Sidecar = s as Sidecar;
      if (!sc) return;
      setSt(sc);
      const label =
        sc.state === "online" ? "online" : sc.state === "connecting" || sc.state === "preparing" ? "connecting" : "offline";
      void sendHeartbeat(label, sc.virtualIp);
    });
    try {
      const bundle = (await api().get("/channels/" + props.channelId + "/mesh/bundle")) as {
        easytier?: { ipv4?: string };
      };
      await nativeRooms()!.join(bundle);
    } catch (error) {
      setSt({ state: "error", detail: String(error).slice(0, 160) });
    }
  };

  onMount(async () => {
    try {
      const info = (await api().get("/channels/" + props.channelId + "/mesh")) as MeshInfo;
      setMesh(info);
      if (info?.status === "active" && nativeRooms()) {
        await startSidecar();
        heartbeat = window.setInterval(() => {
          const sc = st();
          if (!sc) return;
          const label =
            sc.state === "online" ? "online" : sc.state === "connecting" || sc.state === "preparing" ? "connecting" : "offline";
          void sendHeartbeat(label, sc.virtualIp);
        }, 30000);
      }
    } catch {
      // no permission or channel gone
    }
  });

  onCleanup(() => {
    if (heartbeat) window.clearInterval(heartbeat);
    if (nativeRooms()) {
      void nativeRooms()!.leave();
      void sendHeartbeat("offline");
    }
  });

  const enable = async () => {
    setEnabling(true);
    try {
      const info = (await api().put("/channels/" + props.channelId + "/mesh", { provider: "easytier", region: mesh()?.region ?? "cn" })) as MeshInfo;
      setMesh(info);
      if (nativeRooms()) await startSidecar();
    } catch (error) {
      setSt({ state: "error", detail: String(error).slice(0, 160) });
    } finally {
      setEnabling(false);
    }
  };

  const dotState = () =>
    st()?.state === "online"
      ? "online"
      : st()?.state === "connecting" || st()?.state === "preparing"
        ? "connecting"
        : st()?.state === "error" || st()?.state === "offline"
          ? "offline"
          : "idle";

  return (
    <Show when={mesh()}>
      <Bar>
        <Symbol size={16}>lan</Symbol>
        <Show
          when={mesh()!.status === "active"}
          fallback={
            <>
              <span>组网未开启</span>
              <Button variant="tonal" isDisabled={enabling()} onPress={enable}>
                {enabling() ? "开启中…" : "开启组网"}
              </Button>
            </>
          }
        >
          <span>
            组网 · {mesh()!.region} · {mesh()!.node.name}
          </span>
          <Show when={nativeRooms()}>
            <Dot state={dotState() as "online" | "connecting" | "offline" | "idle"} />
            <span>
              {stateLabel(st()?.state ?? "idle")}
              <Show when={st()?.virtualIp}>{" · " + st()!.virtualIp}</Show>
              <Show when={!st()?.virtualIp && mesh()?.my_ip}>{" · " + mesh()!.my_ip}</Show>
            </span>
            <Show when={st()?.detail}>
              <span style={{ color: "var(--md-sys-color-error)" }}>{st()!.detail}</span>
            </Show>
          </Show>
          <Show when={!nativeRooms()}>
            <span>浏览器无法直接组网，请使用桌面端</span>
          </Show>
        </Show>
      </Bar>
    </Show>
  );
}
