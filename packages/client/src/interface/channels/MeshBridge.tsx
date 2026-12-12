/**
 * e7: mesh channel control.
 *
 * Three kinds of state live here:
 * - Mesh INFO is per channel (the `meshMap` below, read through `meshFor`).
 *   ChannelHeader is reused rather than remounted when the user switches
 *   channels, so the header button, the list badge and the dialog all re-load
 *   whenever their `channelId` changes and only ever render the entry that
 *   belongs to that channel — another channel's state can never leak in.
 * - The mesh SESSION is GLOBAL (module-level signals): once joined it survives
 *   channel switches; only an explicit disconnect (or quitting the app) tears
 *   it down. `sessionChannel` tracks ownership so other channels never mistake
 *   the session as theirs.
 * - TRUST is per channel (localStorage). Entering a trusted mesh channel in the
 *   desktop app joins its network automatically. Nothing is ever dropped
 *   silently though: if another channel's network is active at that moment the
 *   dialog opens with a "switching disconnects the current network" warning and
 *   the user confirms the switch there.
 */
import {
  createEffect,
  createSignal,
  For,
  on,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
// Standalone macro: lets the module-level label helpers translate too (resolved against the active locale).
import { t } from "@lingui/core/macro";
import { useClient } from "@revolt/client";
import { useModals } from "@revolt/modal";
import { Button, Checkbox, getSnackbar, IconButton, Symbol } from "@revolt/ui";
import { styled } from "styled-system/jsx";

import { setMeshEventHandler } from "../../lib/events/v1";
import { CopyIpButton } from "./CopyIpButton";

export type Http = {
  get: (path: string) => Promise<unknown>;
  put: (path: string, body: unknown) => Promise<unknown>;
  delete: (path: string) => Promise<unknown>;
};

/** One member of the channel's network as the backend reports it (state: joined | connecting | online | offline | banned). */
export type MeshMemberView = {
  user_id: string;
  state: string;
  virtual_ip?: string;
  peer_info?: string;
  /** While banned (managers only see it): when the ban ends, ISO; year 9999 = permanent. */
  banned_until?: string;
};

type MeshInfo = {
  status: string;
  server_id?: string;
  region: string;
  provider: string;
  node: { name: string; health: string };
  members?: MeshMemberView[];
  my_ip?: string;
  notice?: { title: string; body: string[] };
  /** The caller may kick / ban members (server owner or instance admin). */
  can_manage?: boolean;
};

type PortCheck = { ssh: boolean; rdp: boolean };

type Sidecar =
  | {
      state:
        | "idle"
        | "preparing"
        | "connecting"
        | "online"
        | "offline"
        | "error";
      version?: string;
      detail?: string;
      virtualIp?: string;
      /** peers reported by the sidecar (forwarded to the heartbeat as-is) */
      peers?: unknown;
    }
  | undefined;

const nativeRooms = () => window.native?.rooms;

const Warn = styled("div", {
  base: {
    margin: "6px 0",
    padding: "10px 12px",
    borderRadius: "10px",
    fontSize: "12px",
    lineHeight: 1.5,
    background: "var(--md-sys-color-error-container)",
    color: "var(--md-sys-color-on-error-container)",
  },
});
const Row = styled("div", {
  base: { display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" },
});

export const stateLabel = (st: string) =>
  ({
    idle: t`Not connected`,
    preparing: t`Preparing`,
    connecting: t`Connecting`,
    online: t`Online`,
    offline: t`Disconnected`,
    error: t`Error`,
  })[st] ?? st;
const labelFor = (region: string) =>
  region === "cn" ? t`China` : region === "intl" ? t`Overseas` : region;
/** Provider id → what the user knows it as. */
export const providerLabel = (provider?: string) =>
  provider === "headscale"
    ? "Tailscale"
    : provider === "easytier" || !provider
      ? "EasyTier"
      : provider;

/** Label of the Tailscale option in the provider pickers (self-hosted Headscale control server). */
export const headscaleLabel = () =>
  t`Tailscale (self-hosted Headscale control server)`;
/**
 * Shown when Tailscale is picked: what it needs and what it changes on the user's machine.
 * Kept in one place so the wording can be tweaked here.
 */
export const headscaleNotice = () =>
  t`Tailscale must be installed on your computer. Joining switches Tailscale to this site's control server, which affects your existing Tailscale networks. LAN broadcast discovery is not supported, so connect to other members by their IP in games.`;

/** `type` of an API error: stoat-api throws the raw response text, ours is JSON with a `type`. */
export const errorType = (error: unknown): string | undefined => {
  if (typeof error === "string") {
    try {
      return (JSON.parse(error) as { type?: string }).type;
    } catch {
      return undefined;
    }
  }
  return (error as { type?: string } | undefined)?.type;
};

/** Our typed mesh errors (revolt_result) in words; undefined when it is not one of them. */
const typedErrorText = (type: string | undefined) =>
  type === "MeshBanned"
    ? t`You are banned from this channel's mesh network`
    : type === "MeshKicked"
      ? t`A moderator removed you from this channel's mesh network`
      : type === "NotServerMember"
        ? t`You are no longer a member of this server`
        : type === "MeshUnavailable"
          ? t`Mesh networking is no longer enabled on this channel`
          : undefined;

export const errorText = (error: unknown) => {
  const typed = typedErrorText(errorType(error));
  if (typed) return typed;
  if (typeof error === "string") {
    try {
      const parsed = JSON.parse(error) as { error?: string; type?: string };
      return String(parsed.error ?? parsed.type ?? error).slice(0, 200);
    } catch {
      return error.slice(0, 160);
    }
  }
  const e = (error ?? {}) as { error?: string; type?: string };
  return String(e.error ?? e.type ?? error).slice(0, 200);
};

// ---- per-channel trust ------------------------------------------------------
// Trusted channels join automatically on entry (desktop app only).
const TRUST_KEY = "e7:mesh:trustedChannels";
function readTrusted(): string[] {
  try {
    return JSON.parse(localStorage.getItem(TRUST_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}
const [trustVersion, setTrustVersion] = createSignal(0); // lets reactive readers re-read the list
export function isTrusted(channelId?: string): boolean {
  trustVersion();
  return !!channelId && readTrusted().includes(channelId);
}
export function setChannelTrusted(channelId: string, value: boolean) {
  const list = readTrusted().filter((id) => id !== channelId);
  if (value) list.push(channelId);
  localStorage.setItem(TRUST_KEY, JSON.stringify(list));
  setTrustVersion((v) => v + 1);
}

// ---- per-channel mesh info --------------------------------------------------
// One entry per channel id, replaced immutably so every reader re-renders.
// An entry without `info` means "loaded: not a mesh channel / no access".
type MeshEntry = { info?: MeshInfo };
const [meshMap, setMeshMap] = createSignal<ReadonlyMap<string, MeshEntry>>(
  new Map(),
);
const inflight = new Map<string, Promise<MeshEntry>>();

/** Mesh info already loaded for this channel; undefined = not loaded (yet) or not a mesh channel. */
export const meshFor = (channelId?: string): MeshInfo | undefined => {
  const entry = channelId ? meshMap().get(channelId) : undefined;
  return entry?.info;
};
const isMeshChannel = (channelId: string) =>
  meshFor(channelId)?.status === "active";

/**
 * Server answers that definitively mean this channel has no accessible mesh.
 * Everything else (above all Chromium's ERR_NETWORK_CHANGED / TypeError when EasyTier
 * or Tailscale creates a TUN adapter, or 5xx/timeout) is transient: it must NEVER wipe
 * a known active entry from meshMap (which empties the open dialog and hides the header
 * button & member sidebar until reload).
 */
const DEFINITIVE_MESH_ERRORS = new Set([
  "NotFound",
  "MissingPermission",
  "NotServerMember",
  "FailedValidation",
  "MeshUnavailable",
]);

/** Fetch (or re-fetch) a channel's mesh info. Concurrent callers share one request. */
export function loadMeshInfo(channelId: string, api: Http): Promise<MeshEntry> {
  const pending = inflight.get(channelId);
  if (pending) return pending;
  const request = (async () => {
    try {
      const entry: MeshEntry = {
        info: (await api.get("/channels/" + channelId + "/mesh")) as MeshInfo,
      };
      inflight.delete(channelId);
      setMeshMap((prev) => new Map(prev).set(channelId, entry));
      return entry;
    } catch (error) {
      inflight.delete(channelId);
      const type = errorType(error);
      if (type && DEFINITIVE_MESH_ERRORS.has(type)) {
        const entry: MeshEntry = {}; // not a mesh channel, no permission, or channel gone
        setMeshMap((prev) => new Map(prev).set(channelId, entry));
        return entry;
      }
      // Transient / network failure: keep any already-known entry and do not poison meshMap.
      return meshMap().get(channelId) ?? {};
    }
  })();
  inflight.set(channelId, request);
  return request;
}

/** Load only if this channel has not been seen yet (channel-list badges); header and dialog revalidate. */
export function ensureMeshInfo(
  channelId: string,
  api: Http,
): Promise<MeshEntry> {
  const known = meshMap().get(channelId);
  return known ? Promise.resolve(known) : loadMeshInfo(channelId, api);
}

/** Replace a channel's info in place (the member routes answer with the refreshed info). */
function setMeshInfo(channelId: string, info: MeshInfo) {
  inflight.delete(channelId);
  setMeshMap((prev) => new Map(prev).set(channelId, { info }));
}

export type MeshMemberAction = "kick" | "ban" | "unban";

/**
 * Kick / ban / unban a member (server owner or instance admin; the backend checks).
 * `minutes` only for ban: 0 / undefined = permanent. The refreshed info the backend
 * answers with is pushed into the shared map, so the member list updates at once.
 */
export async function meshMemberAction(
  api: Http,
  channelId: string,
  userId: string,
  action: MeshMemberAction,
  minutes = 0,
): Promise<MeshInfo> {
  const base = "/channels/" + channelId + "/mesh/members/" + userId;
  const info = (await (action === "kick"
    ? api.delete(base)
    : action === "ban"
      ? api.put(base + "/ban", { minutes })
      : api.delete(base + "/ban"))) as MeshInfo;
  setMeshInfo(channelId, info);
  return info;
}

// ---- global mesh session ----------------------------------------------------
const [st, setSt] = createSignal<Sidecar>();
const [sessionChannel, setSessionChannel] = createSignal<string>();
const [joining, setJoining] = createSignal<string>(); // channel with a join in flight
let heartbeat: number | undefined;
let sessionApi: Http | undefined; // api of the running session, for heartbeats triggered by sidecar events
let lastBeat = ""; // "<state>|<ip>" last reported, so a status burst does not spam the backend
let listening = false;
let joinQueue: Promise<unknown> = Promise.resolve();
let enteredChannel: string | undefined; // the channel the header is showing right now
let promptedFor: string | undefined; // "<channel>:<session>" already asked about during this visit

const connected = (sc: Sidecar) =>
  sc?.state === "online" ||
  sc?.state === "connecting" ||
  sc?.state === "preparing";
const sessionFor = (channelId?: string) =>
  sessionChannel() === channelId ? st() : undefined;
const sessionConnectedHere = (channelId: string) => {
  const sc = sessionFor(channelId);
  return !!sc && connected(sc);
};
const sessionElsewhere = (channelId: string) => {
  const id = sessionChannel();
  return !!id && id !== channelId && connected(st());
};

const beatLabel = (sc: Sidecar) =>
  sc?.state === "online"
    ? "online"
    : sc?.state === "connecting" || sc?.state === "preparing"
      ? "connecting"
      : "offline";

/** Report the sidecar state to the backend (keeps the member list + last_seen fresh). */
function sendBeat(
  api: Http,
  channelId: string,
  sc: Sidecar,
  skipIfUnchanged: boolean,
) {
  if (!sc) return;
  const label = beatLabel(sc);
  const key = label + "|" + (sc.virtualIp ?? "");
  if (skipIfUnchanged && key === lastBeat) return;
  lastBeat = key;
  void api
    .put("/channels/" + channelId + "/mesh/heartbeat", {
      state: label,
      virtual_ip: sc.virtualIp,
      ...(Array.isArray(sc.peers) ? { peers: sc.peers } : {}),
    })
    .catch((error) => void onBeatRefused(api, channelId, error));
}

/**
 * The server pushed a mesh event (bonfire): the same reactions as to a refused heartbeat,
 * but immediate. A changed secret re-joins; the end of a membership stops the sidecar and
 * says why (a snackbar — the system bot also DMs the reason).
 */
setMeshEventHandler((client, event) => {
  const api = client.api as unknown as Http;
  if (event.channel !== sessionChannel()) return; // not our session (or none)
  if (event.type === "MeshNetworkReset") {
    if (!joining()) void joinMesh(event.channel, api).catch(() => {});
    return;
  }
  getSnackbar()?.show({
    message:
      typedErrorText(event.banned ? "MeshBanned" : "MeshKicked") ??
      t`Removed from this channel's mesh network`,
    placement: "bottom",
    closeable: true,
    autoCloseDelay: 10000,
  });
  void leaveMesh(api);
});

/**
 * The server refused a heartbeat. Never silent: a rotated secret re-joins (new bundle,
 * sidecar restarts); every other refusal — kicked, banned, gone from the server, mesh
 * disabled or channel deleted — means this session is over and the sidecar is stopped.
 */
function onBeatRefused(api: Http, channelId: string, error: unknown) {
  if (sessionChannel() !== channelId) return; // moved on already
  const type = errorType(error);
  if (type === "SecretRotated") {
    if (!joining()) void joinMesh(channelId, api).catch(() => {});
    return;
  }
  if (
    type === "NotServerMember" ||
    type === "MissingPermission" ||
    type === "MeshKicked" ||
    type === "MeshBanned" ||
    type === "MeshUnavailable"
  ) {
    void leaveMesh(api);
  }
}

/** Subscribe to sidecar status events once per page (onStatus registers a new listener every call). */
function listenForStatus() {
  const rooms = nativeRooms();
  if (!rooms || listening) return;
  listening = true;
  rooms.onStatus((s) => {
    const sc = s as Sidecar;
    if (!sc) return;
    const prevState = st()?.state;
    setSt(sc);
    // A fresh online / connecting state is reported right away instead of waiting for the 30 s tick,
    // so other members see the user appear without delay.
    const channelId = sessionChannel();
    if (channelId && sessionApi && connected(sc)) {
      sendBeat(sessionApi, channelId, sc, true);
      // Once the TUN interface is up and online, refresh mesh info so my_ip and the member list
      // catch up even if the fetch right after join() was aborted by ERR_NETWORK_CHANGED.
      if (sc.state === "online" && prevState !== "online") {
        void loadMeshInfo(channelId, sessionApi);
      }
    }
  });
}

async function joinNow(channelId: string, api: Http) {
  if (!nativeRooms()) return;
  if (sessionChannel() && sessionChannel() !== channelId) {
    // one mesh at a time: leaving the old channel's network (the dialog warned about this)
    await leaveMesh(api);
  }
  setSessionChannel(channelId);
  sessionApi = api;
  lastBeat = "";
  setJoining(channelId);
  listenForStatus();
  try {
    setSt({ state: "preparing", detail: t`Fetching join details` });
    // confirm travels in a PUT body: the wrapper drops query params on custom GET routes
    const bundle = (await api.put("/channels/" + channelId + "/mesh/bundle", {
      confirm: true,
    })) as {
      easytier?: { ipv4?: string };
    };
    setSt({ state: "preparing", detail: t`Starting` });
    await nativeRooms()!.join(bundle);
    void loadMeshInfo(channelId, api); // my_ip / members are fresh for the dialog and the member sidebar
    if (heartbeat) window.clearInterval(heartbeat);
    heartbeat = window.setInterval(
      () => sendBeat(api, channelId, st(), false),
      30000,
    );
  } catch (error) {
    setSt({ state: "error", detail: errorText(error) });
    throw error;
  } finally {
    setJoining(undefined);
  }
}

/** Join a channel's network. Joins are serialised so a slow one cannot race a newer one. */
export function joinMesh(channelId: string, api: Http): Promise<void> {
  const run = joinQueue.then(
    () => joinNow(channelId, api),
    () => joinNow(channelId, api),
  );
  joinQueue = run.catch(() => {});
  return run;
}

export async function leaveMesh(api: Http) {
  if (heartbeat) window.clearInterval(heartbeat);
  heartbeat = undefined;
  const channelId = sessionChannel();
  await nativeRooms()?.leave();
  setSessionChannel(undefined);
  setSt({ state: "idle" });
  if (channelId)
    void api
      .put("/channels/" + channelId + "/mesh/heartbeat", { state: "offline" })
      .catch(() => {});
}

/**
 * The user opened this channel (desktop app): a trusted mesh channel joins on
 * its own. If another channel's network is active, or the automatic join fails,
 * the dialog opens instead — never a silent disconnect, never a silent failure.
 */
export async function onChannelEntered(
  channelId: string,
  api: Http,
  openModal: (modal: { type: "mesh"; channelId: string }) => void,
) {
  if (!nativeRooms()) return;
  if (promptedFor && !promptedFor.startsWith(channelId + ":"))
    promptedFor = undefined; // came back via another channel
  const { info } = await loadMeshInfo(channelId, api);
  if (enteredChannel !== channelId) return; // moved on before the answer arrived
  if (info?.status !== "active" || !isTrusted(channelId)) return;
  if (sessionChannel() === channelId) return;

  if (sessionElsewhere(channelId)) {
    const key = channelId + ":" + sessionChannel();
    if (promptedFor === key) return; // already asked during this visit (e.g. header remounted)
    promptedFor = key;
    openModal({ type: "mesh", channelId });
    return;
  }
  promptedFor = undefined;
  try {
    await joinMesh(channelId, api);
  } catch {
    openModal({ type: "mesh", channelId }); // shows the error with a retry button
  }
}

/** Header icon button: tooltip = mesh + node + state; opens the dialog. */
export function MeshHeaderButton(props: { channelId: string }) {
  const client = useClient();
  const { openModal } = useModals();
  const api = () => client().api as unknown as Http;
  // ChannelHeader is reused (not remounted) when switching channels: follow the id.
  createEffect(
    on(
      () => props.channelId,
      (id) => {
        enteredChannel = id;
        onCleanup(() => {
          if (enteredChannel === id) enteredChannel = undefined;
        });
        void onChannelEntered(id, api(), openModal);
      },
    ),
  );

  const tooltip = () => {
    const info = meshFor(props.channelId);
    if (!info || info.status !== "active") return t`Mesh network`;
    const base =
      t`Mesh network` + " · " + labelFor(info.region) + " · " + info.node.name;
    const sc = sessionFor(props.channelId);
    return sc && connected(sc)
      ? base +
          " · " +
          stateLabel(sc.state) +
          (sc.virtualIp ? " " + sc.virtualIp : "")
      : base;
  };

  return (
    <Show when={isMeshChannel(props.channelId)}>
      <IconButton
        onPress={() =>
          openModal({
            type: "mesh",
            channelId: props.channelId,
          })
        }
        use:floating={{
          tooltip: {
            placement: "bottom",
            content: tooltip(),
          },
        }}
      >
        <Symbol>lan</Symbol>
      </IconButton>
    </Show>
  );
}

/** The dialog: switch warning, safety notice (untrusted channels only), trust toggle, join / leave, current state. */
export function MeshDialog(props: {
  show: boolean;
  onClose: () => void;
  channelId: string;
}) {
  const client = useClient();
  const api = () => client().api as unknown as Http;
  const [localBusy, setLocalBusy] = createSignal(false);
  const [ports, setPorts] = createSignal<PortCheck>();
  const info = () => meshFor(props.channelId);
  const sc = () => sessionFor(props.channelId);
  const trusted = () => isTrusted(props.channelId);
  const busy = () => localBusy() || joining() === props.channelId;

  // The live session owned by ANOTHER channel: joining here would drop it.
  const elsewhere = () => sessionElsewhere(props.channelId);
  /** Own virtual address: live from the sidecar, else the address the backend assigned. */
  const ownIp = () => sc()?.virtualIp || info()?.my_ip;
  const elsewhereName = () => {
    const id = sessionChannel();
    const channel = id ? client().channels.get(id) : undefined;
    return channel?.name ?? (id ? id.slice(-6) : "");
  };
  const elsewhereState = () => {
    const s = st();
    return s
      ? stateLabel(s.state) + (s.virtualIp ? " · " + s.virtualIp : "")
      : "";
  };

  onMount(async () => {
    await loadMeshInfo(props.channelId, api());
    setPorts(
      await (nativeRooms()?.portCheck?.() ?? Promise.resolve(undefined)),
    );
  });

  const joinNow = async () => {
    setLocalBusy(true);
    try {
      await joinMesh(props.channelId, api());
    } catch (error) {
      // error already rendered from the signal
    } finally {
      setLocalBusy(false);
    }
  };

  return (
    <Show
      when={info()?.status === "active"}
      fallback={
        <div
          data-e7-mesh-dialog
          style={{
            display: "flex",
            "flex-direction": "column",
            gap: "10px",
            "font-size": "13px",
          }}
        >
          <Show
            when={sessionConnectedHere(props.channelId)}
            fallback={
              <Row>
                <span>{t`Loading…`}</span>
                <Button
                  variant="text"
                  onPress={() => void loadMeshInfo(props.channelId, api())}
                >
                  {t`Refresh status`}
                </Button>
              </Row>
            }
          >
            <Row>
              <span>
                {t`Status: ${stateLabel(sc()!.state)}`} · {ownIp() || "—"}
              </span>
              <Show when={ownIp()}>
                <CopyIpButton ip={ownIp()!} />
              </Show>
              <Button
                variant="text"
                isDisabled={busy()}
                onPress={() => void leaveMesh(api())}
              >
                {t`Disconnect`}
              </Button>
              <Button
                variant="text"
                onPress={() => void loadMeshInfo(props.channelId, api())}
              >
                {t`Refresh status`}
              </Button>
            </Row>
          </Show>
        </div>
      }
    >
      <div
        data-e7-mesh-dialog
        data-trusted={trusted() ? "1" : "0"}
        style={{
          display: "flex",
          "flex-direction": "column",
          gap: "10px",
          "font-size": "13px",
        }}
      >
        <Row>
          <Symbol size={16}>lan</Symbol>
          <span>
            {t`Mesh channel`} · {providerLabel(info()!.provider)} ·{" "}
            {labelFor(info()!.region)} · {info()!.node.name}(
            {info()!.node.health})
          </span>
        </Row>

        <Show
          when={sessionConnectedHere(props.channelId)}
          fallback={
            <>
              {/* Always shown, trusted or not: switching must never drop a network silently. */}
              <Show when={elsewhere()}>
                <Warn>
                  <div style={{ "font-weight": 700, "margin-bottom": "4px" }}>
                    <Symbol size={14}>warning</Symbol>{" "}
                    {t`Switching will disconnect your current network`}
                  </div>
                  <div>
                    {t`You are connected to the mesh network of #${elsewhereName()} (${elsewhereState()}). Joining this channel disconnects it first; to get back onto #${elsewhereName()}'s network, return to that channel and reconnect.`}
                  </div>
                </Warn>
              </Show>
              {/* The safety notice is for channels you have not decided to trust yet. */}
              <Show when={!trusted()}>
                <Warn>
                  <div style={{ "font-weight": 700, "margin-bottom": "4px" }}>
                    <Symbol size={14}>warning</Symbol>{" "}
                    {info()!.notice?.title ?? t`Please confirm before joining`}
                  </div>
                  <Show when={ports()?.ssh}>
                    <div style={{ "font-weight": 700, margin: "4px 0" }}>
                      ⚠{" "}
                      {t`Your computer is listening on port 22 (SSH) — members of the mesh network may try to connect to it`}
                    </div>
                  </Show>
                  <Show when={ports()?.rdp}>
                    <div style={{ "font-weight": 700, margin: "4px 0" }}>
                      ⚠{" "}
                      {t`Your computer is listening on port 3389 (Remote Desktop) — members of the mesh network may try to connect to it`}
                    </div>
                  </Show>
                  <For each={info()!.notice?.body ?? []}>
                    {(line) => <div>{line}</div>}
                  </For>
                </Warn>
              </Show>
              <Show when={!nativeRooms()}>
                <p
                  style={{
                    color: "var(--md-sys-color-on-surface-variant)",
                    margin: 0,
                  }}
                >
                  {t`The browser cannot join mesh networks directly — please use the desktop app.`}
                </p>
              </Show>
              <Show when={sc()?.state === "error" && sc()?.detail}>
                <div style={{ color: "var(--md-sys-color-error)" }}>
                  {sc()!.detail}
                </div>
              </Show>
              <Row>
                <Button
                  variant="filled"
                  isDisabled={busy() || !nativeRooms()}
                  onPress={joinNow}
                >
                  {busy()
                    ? t`Connecting…`
                    : elsewhere()
                      ? t`Disconnect from #${elsewhereName()} and join this channel`
                      : trusted()
                        ? t`Join mesh network`
                        : t`I understand the risks, join the mesh network`}
                </Button>
              </Row>
            </>
          }
        >
          <Row>
            <span>
              {t`Status: ${stateLabel(sc()!.state)}`} · {ownIp() || "—"}
            </span>
            <Show when={ownIp()}>
              <CopyIpButton ip={ownIp()!} />
            </Show>
            <Button
              variant="text"
              isDisabled={busy()}
              onPress={() => void leaveMesh(api())}
            >
              {t`Disconnect`}
            </Button>
          </Row>
          <Show when={sc()?.detail}>
            <div style={{ color: "var(--md-sys-color-on-surface-variant)" }}>
              {sc()!.detail}
            </div>
          </Show>
        </Show>

        {/* Per channel — never shared with sibling channels of the same server. */}
        <Show when={nativeRooms()}>
          <Row>
            <Checkbox
              checked={trusted()}
              onChange={(e) =>
                setChannelTrusted(props.channelId, e.currentTarget.checked)
              }
            >
              {t`Trust this channel — join automatically on entry`}
            </Checkbox>
          </Row>
        </Show>
      </div>
    </Show>
  );
}
