import { For, Show, Switch, Match, createSignal, onMount } from "solid-js";
import { useNavigate, useParams } from "@revolt/routing";
import { useClient } from "@revolt/client";
import { useModals } from "@revolt/modal";
import {
  Avatar,
  Button,
  Header,
  IconButton,
  List,
  ListItem,
  NavigationRail,
  NavigationRailItem,
  OverflowingText,
  useSnackbar,
  main,
} from "@revolt/ui";
import { Symbol } from "@revolt/ui/components/utils/Symbol";
import { styled } from "styled-system/jsx";

import { HeaderIcon } from "./common/CommonHeader";

/**
 * e7: rooms (异地组网). Mirrors the Friends page: header + navigation rail + list,
 * plus /rooms/:id (detail) and /rooms/join/:code (join via invite code).
 */

type Member = {
  user_id: string;
  role: string;
  state: string;
  virtual_ip?: string;
  peer_info?: string;
  last_seen?: string;
};
type RoomView = {
  id: string;
  name: string;
  description?: string;
  game?: string;
  region: string;
  node_id: string;
  scope: { type: "public" | "invite" | "server"; server?: string; channel?: string };
  max_members: number;
  owner_id: string;
  status: string;
  created_at: string;
  members: Member[];
  node: { name: string; type: string; region: string; community: boolean; health: string };
};
type Invite = { code: string; room_id: string; max_uses?: number; uses: number };

// Our routes are not in stoat-api's typed route table; talk to the wrapper loosely.
// NOTE: useClient() must be called during component setup (it uses context), never lazily.
type Http = {
  get: (path: string) => Promise<unknown>;
  put: (path: string, body: unknown) => Promise<unknown>;
  post: (path: string, body: unknown) => Promise<unknown>;
  delete: (path: string) => Promise<unknown>;
};
// Captures the accessor obtained at setup time; the raw api is read lazily per call.
const http = (client: () => { api: unknown }): Http => {
  const raw = () => client().api as unknown as Http;
  return {
    get: (path) => raw().get(path),
    put: (path, body) => raw().put(path, body),
    post: (path, body) => raw().post(path, body),
    delete: (path) => raw().delete(path),
  };
};
const getRooms = async (api: Http, path: string): Promise<RoomView[]> => (await api.get(path)) as RoomView[];
const getRoom = async (api: Http, id: string): Promise<RoomView> => (await api.get(`/rooms/${id}`)) as RoomView;
// stoat-api throws the response body as a string; our errors are {"type":"FailedValidation","error":"…"}.
const errorText = (error: unknown, fallback: string) => {
  let value: unknown = error;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return String(value).slice(0, 120) || fallback;
    }
  }
  const v = value as { error?: string; type?: string };
  return v?.error ?? v?.type ?? fallback;
};

const Base = styled("div", {
  base: { width: "100%", display: "flex", flexDirection: "column", color: "var(--md-sys-color-on-surface)" },
});
const Secondary = styled("div", {
  base: {
    fontSize: "13px",
    color: "var(--md-sys-color-on-surface-variant)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
});
const Dot = styled("span", {
  base: { display: "inline-block", width: "10px", height: "10px", borderRadius: "50%", marginRight: "6px", background: "var(--md-sys-color-outline)" },
  variants: {
    state: {
      online: { background: "var(--md-sys-color-primary)" },
      connecting: { background: "#f9a825" },
      joined: { background: "var(--md-sys-color-outline)" },
      offline: { background: "var(--md-sys-color-outline-variant)" },
    },
  },
});

function scopeLabel(scope: RoomView["scope"]) {
  switch (scope.type) {
    case "public":
      return "🌍 公开";
    case "invite":
      return "🔒 仅邀请";
    case "server":
      return "🖥️ 仅服务器";
  }
}
function stateOf(m: Member): "online" | "connecting" | "joined" | "offline" {
  if (m.state === "online" || m.state === "connecting") {
    const seen = m.last_seen ? Date.parse(m.last_seen) : NaN;
    if (!Number.isFinite(seen) || Date.now() - seen > 90_000) return "offline";
  }
  return (m.state as "online" | "connecting" | "joined" | "offline") ?? "joined";
}
const stateLabel = (s: string) =>
  s === "online" ? "在线" : s === "connecting" ? "连接中" : s === "offline" ? "离线" : "已加入，未连接";

export function Rooms() {
  const params = useParams<{ id?: string; code?: string; "*": string }>();
  return (
    <Base>
      <Show when={params.code} keyed>
        {(code) => <RoomJoin code={code} />}
      </Show>
      <Show when={!params.code && params.id} keyed>
        {(id) => <RoomDetail id={id} />}
      </Show>
      <Show when={!params.code && !params.id}>
        <RoomList />
      </Show>
    </Base>
  );
}

export function openCreateRoom(client: ReturnType<typeof useClient>, onCreated: (id: string) => void) {
  // helper for other places (e.g. systembot deep links) – not used yet
  void client;
  void onCreated;
}

function RoomList() {
  const client = useClient();
  const api = http(client);
  const navigate = useNavigate();
  const { openModal } = useModals();
  const snackbar = useSnackbar();
  const [page, setPage] = createSignal("mine");
  const [mine, setMine] = createSignal<RoomView[]>([]);
  const [pub, setPub] = createSignal<RoomView[]>([]);
  const [loading, setLoading] = createSignal(false);

  async function refresh() {
    setLoading(true);
    try {
      const [m, p] = await Promise.all([getRooms(api, "/rooms"), getRooms(api, "/rooms/public")]);
      setMine(m);
      setPub(p);
    } catch (error) {
      snackbar.show({ message: errorText(error, "加载房间失败") });
    } finally {
      setLoading(false);
    }
  }
  onMount(() => void refresh());

  async function join(room: RoomView) {
    try {
      await api.put(`/rooms/${room.id}/members/@me`, {});
      snackbar.show({ message: `已加入 ${room.name}` });
      await refresh();
    } catch (error) {
      snackbar.show({ message: errorText(error, "加入失败") });
    }
  }

  const list = () => (page() === "mine" ? mine() : pub());
  const isMember = (room: RoomView) => room.members.some((m) => m.user_id === client().user?.id);

  return (
    <>
      <Header placement="primary">
        <HeaderIcon>
          <Symbol>sports_esports</Symbol>
        </HeaderIcon>
        房间
      </Header>
      <main class={main()}>
        <div style={{ position: "relative", "min-height": 0 }}>
          <NavigationRail contained value={page} onValue={setPage}>
            <div style={{ "margin-top": "6px", "margin-bottom": "12px", display: "flex", "flex-direction": "column", gap: "8px" }}>
              <IconButton
                variant="filled"
                shape="square"
                onPress={() =>
                  openModal({
                    type: "create_room",
                    client: client(),
                    onCreated: (id) => {
                      void refresh();
                      navigate(`/rooms/${id}`);
                    },
                  })
                }
                use:floating={{ tooltip: { placement: "right", content: "创建房间" } }}
              >
                <Symbol>add</Symbol>
              </IconButton>
              <IconButton
                shape="square"
                onPress={() =>
                  openModal({
                    type: "join_room",
                    client: client(),
                    onJoined: (id) => navigate(`/rooms/${id}`),
                  })
                }
                use:floating={{ tooltip: { placement: "right", content: "通过邀请码加入" } }}
              >
                <Symbol>link</Symbol>
              </IconButton>
            </div>
            <NavigationRailItem icon={<Symbol>meeting_room</Symbol>} value="mine">
              我的房间
            </NavigationRailItem>
            <NavigationRailItem icon={<Symbol>public</Symbol>} value="public">
              公开房间
            </NavigationRailItem>
          </NavigationRail>
          <div class="FriendsList" use:scrollable>
            <Show when={!loading() && list().length === 0}>
              <div style={{ padding: "24px", color: "var(--md-sys-color-on-surface-variant)", "text-align": "center" }}>
                {page() === "mine" ? "还没有加入任何房间" : "还没有公开房间"}
              </div>
            </Show>
            <List>
              <For each={list()}>
                {(room) => (
                  <ListItem onClick={() => navigate(`/rooms/${room.id}`)}>
                    <div style={{ display: "flex", "align-items": "center", width: "100%", cursor: "pointer" }}>
                      <Avatar
                        slot="icon"
                        size={36}
                        shape="rounded-square"
                        fallback={<Symbol>{room.game ? "videogame_asset" : "lan"}</Symbol>}
                        overlay={<Dot state={room.node.health === "ok" || room.node.health === "assumed" ? "online" : "offline"} />}
                      />
                      <div style={{ flex: "1 1 auto", "min-width": 0 }}>
                        <OverflowingText>{room.name}</OverflowingText>
                        <Secondary>
                          {scopeLabel(room.scope)} · {room.members.length}/{room.max_members} 人 · {room.node.name}
                          {room.game ? ` · ${room.game}` : ""}
                        </Secondary>
                      </div>
                      <div style={{ "margin-left": "12px", "flex-shrink": 0 }}>
                        <Show
                          when={isMember(room)}
                          fallback={
                            <Button variant="text" onPress={() => join(room)}>
                              加入
                            </Button>
                          }
                        >
                          <Button variant="text" onPress={() => navigate(`/rooms/${room.id}`)}>
                            进入
                          </Button>
                        </Show>
                      </div>
                    </div>
                  </ListItem>
                )}
              </For>
            </List>
          </div>
        </div>
      </main>
    </>
  );
}

function RoomDetail(props: { id: string }) {
  const client = useClient();
  const api = http(client);
  const navigate = useNavigate();
  const snackbar = useSnackbar();
  const [room, setRoom] = createSignal<RoomView>();
  const [bundle, setBundle] = createSignal<string>();
  const [invite, setInvite] = createSignal<Invite>();

  async function load() {
    try {
      setRoom(await getRoom(api, props.id));
    } catch (error) {
      snackbar.show({ message: errorText(error, "房间不存在或你没有权限查看") });
      navigate("/rooms");
    }
  }
  onMount(() => void load());
  const me = () => client().user?.id;
  const isMember = () => room()?.members.some((m) => m.user_id === me());
  const isOwner = () => room()?.owner_id === me();
  const serverName = () => {
    const id = room()?.scope.server;
    return id ? client().servers.get(id)?.name ?? id : "";
  };
  const user = (id: string) => client().users.get(id);

  async function join() {
    try {
      setRoom((await api.put(`/rooms/${props.id}/members/@me`, {})) as RoomView);
      snackbar.show({ message: "已加入房间" });
    } catch (error) {
      snackbar.show({ message: errorText(error, "加入失败") });
    }
  }
  async function leave() {
    await api.delete(`/rooms/${props.id}/members/@me`);
    navigate("/rooms");
  }
  async function close() {
    await api.delete(`/rooms/${props.id}`);
    snackbar.show({ message: "房间已关闭" });
    navigate("/rooms");
  }
  async function showBundle() {
    try {
      const b = await api.get(`/rooms/${props.id}/members/@me/join-bundle`);
      setBundle(JSON.stringify(b, null, 2));
    } catch (error) {
      snackbar.show({ message: errorText(error, "还没有加入房间") });
    }
  }
  async function createInvite() {
    try {
      setInvite((await api.post(`/rooms/${props.id}/invites`, {})) as Invite);
    } catch (error) {
      snackbar.show({ message: errorText(error, "生成邀请失败") });
    }
  }
  const inviteLink = () => `${location.origin}/rooms/join/${invite()?.code}`;

  return (
    <>
      <Header placement="primary">
        <HeaderIcon>
          <Symbol>arrow_back</Symbol>
        </HeaderIcon>
        <span style={{ cursor: "pointer" }} onClick={() => navigate("/rooms")}>
          房间
        </span>
        <span style={{ color: "var(--md-sys-color-outline)", margin: "0 8px" }}>›</span>
        <OverflowingText>{room()?.name ?? "…"}</OverflowingText>
      </Header>
      <main class={main()}>
        <div use:scrollable style={{ padding: "16px 24px", display: "flex", gap: "24px", "flex-wrap": "wrap", "align-content": "flex-start" }}>
          <div style={{ flex: "2 1 360px", "min-width": 0 }}>
            <div style={{ display: "flex", gap: "8px", "align-items": "center", "flex-wrap": "wrap" }}>
              <h2 style={{ margin: 0 }}>{room()?.name}</h2>
              <Show when={room()}>
                <Secondary>
                  {scopeLabel(room()!.scope)}
                  {room()!.scope.type === "server" ? ` ${serverName()}` : ""} · {room()!.node.type} · {room()!.node.name}
                  {room()!.node.community ? "（社区节点）" : ""} · {room()!.members.length}/{room()!.max_members} 人
                </Secondary>
              </Show>
            </div>
            <Show when={room()?.description}>
              <p style={{ color: "var(--md-sys-color-on-surface-variant)" }}>{room()!.description}</p>
            </Show>
            <h3 style={{ "font-size": "14px", color: "var(--md-sys-color-on-surface-variant)", margin: "16px 0 4px" }}>成员</h3>
            <List>
              <For each={room()?.members ?? []}>
                {(m) => (
                  <ListItem>
                    <div style={{ display: "flex", "align-items": "center", width: "100%" }}>
                      <Avatar
                        slot="icon"
                        size={32}
                        src={user(m.user_id)?.avatarURL}
                        fallback={<Symbol>person</Symbol>}
                        overlay={<Dot state={stateOf(m)} />}
                      />
                      <div style={{ flex: "1 1 auto", "min-width": 0 }}>
                        <OverflowingText>
                          {user(m.user_id)?.displayName ?? m.user_id}
                          {m.role === "owner" ? "（房主）" : ""}
                        </OverflowingText>
                        <Secondary>
                          {m.virtual_ip ?? "—"} · {stateLabel(stateOf(m))}
                        </Secondary>
                      </div>
                    </div>
                  </ListItem>
                )}
              </For>
            </List>
          </div>
          <div style={{ flex: "1 1 240px", display: "flex", "flex-direction": "column", gap: "10px", "align-items": "stretch" }}>
            <Show when={isMember()} fallback={<Button onPress={join}>加入房间</Button>}>
              <Button
                onPress={() => {
                  window.location.href = `e7://room/${props.id}/join`;
                  void showBundle();
                }}
              >
                加入组网
              </Button>
              <Button variant="tonal" onPress={showBundle}>
                查看入网参数
              </Button>
              <Button variant="tonal" onPress={createInvite}>
                生成邀请
              </Button>
              <Show when={invite()}>
                {(inv) => (
                  <div style={{ "font-size": "13px", "word-break": "break-all", background: "var(--md-sys-color-surface-container-high)", padding: "10px", "border-radius": "10px" }}>
                    邀请码 <b>{inv().code}</b>
                    <br />
                    <a href={inviteLink()} style={{ color: "var(--md-sys-color-primary)" }} onClick={(e) => { e.preventDefault(); navigate(`/rooms/join/${inv().code}`); }}>
                      {inviteLink()}
                    </a>
                    <Show when={inv().max_uses}>
                      {" "}（可用 {inv().max_uses} 次，已用 {inv().uses}）
                    </Show>
                  </div>
                )}
              </Show>
              <Show when={!isOwner()}>
                <Button variant="text" onPress={leave}>
                  离开房间
                </Button>
              </Show>
              <Show when={isOwner()}>
                <Button variant="text" onPress={close}>
                  关闭房间
                </Button>
              </Show>
            </Show>
            <Show when={bundle()}>
              <pre style={{ "font-size": "12px", "white-space": "pre-wrap", "user-select": "text", background: "var(--md-sys-color-surface-container-high)", padding: "10px", "border-radius": "10px" }}>
                {bundle()}
              </pre>
            </Show>
            <Secondary style={{ "font-size": "12px" }}>
              组网需要桌面端；未安装时可按入网参数手动运行 easytier-core。
            </Secondary>
          </div>
        </div>
      </main>
    </>
  );
}

function RoomJoin(props: { code: string }) {
  const client = useClient();
  const api = http(client);
  const navigate = useNavigate();
  const snackbar = useSnackbar();
  const [room, setRoom] = createSignal<RoomView>();
  const [busy, setBusy] = createSignal(false);

  onMount(async () => {
    try {
      setRoom((await api.get(`/rooms/invite/${props.code}`)) as RoomView);
    } catch (error) {
      snackbar.show({ message: errorText(error, "邀请码无效") });
      navigate("/rooms");
    }
  });
  const isMember = () => room()?.members.some((m) => m.user_id === client().user?.id);

  async function join() {
    setBusy(true);
    try {
      const joined = (await api.put(`/rooms/join/${props.code}`, {})) as RoomView;
      snackbar.show({ message: `已加入 ${joined.name}` });
      navigate(`/rooms/${joined.id}`);
    } catch (error) {
      snackbar.show({ message: errorText(error, "加入失败") });
      setBusy(false);
    }
  }

  return (
    <>
      <Header placement="primary">
        <HeaderIcon>
          <Symbol>link</Symbol>
        </HeaderIcon>
        通过邀请加入
      </Header>
      <main class={main()}>
        <div use:scrollable style={{ padding: "24px", display: "flex", "flex-direction": "column", gap: "16px", "align-items": "flex-start" }}>
          <Show when={room()} fallback={<Secondary>正在解析邀请码…</Secondary>}>
            {(r) => (
              <>
                <h2 style={{ margin: 0 }}>{r().name}</h2>
                <Secondary>
                  {scopeLabel(r().scope)} · {r().members.length}/{r().max_members} 人 · {r().node.name}
                  {r().game ? ` · ${r().game}` : ""}
                </Secondary>
                <Show when={r().description}>
                  <p style={{ color: "var(--md-sys-color-on-surface-variant)", margin: 0 }}>{r().description}</p>
                </Show>
                <Show when={!isMember()} fallback={<Button onPress={() => navigate(`/rooms/${r().id}`)}>你已加入，进入房间</Button>}>
                  <Button onPress={join} isDisabled={busy()}>
                    加入房间
                  </Button>
                </Show>
              </>
            )}
          </Show>
        </div>
      </main>
    </>
  );
}
