import { For, Show, Switch, Match, createMemo, createSignal, onMount } from "solid-js";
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
 * plus a detail view at /rooms/:id.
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

// Our routes are not in stoat-api's typed route table; talk to the wrapper loosely.
type Http = {
  get: (path: string) => Promise<unknown>;
  put: (path: string, body: unknown) => Promise<unknown>;
  post: (path: string, body: unknown) => Promise<unknown>;
  delete: (path: string) => Promise<unknown>;
};
const api = () => useClient()().api as unknown as Http;
const getRooms = async (path: string): Promise<RoomView[]> => (await api().get(path)) as RoomView[];
const getRoom = async (id: string): Promise<RoomView> => (await api().get(`/rooms/${id}`)) as RoomView;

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
  base: {
    display: "inline-block",
    width: "10px",
    height: "10px",
    borderRadius: "50%",
    marginRight: "6px",
    background: "var(--md-sys-color-outline)",
  },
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

export function Rooms() {
  const params = useParams<{ id?: string; "*": string }>();
  return (
    <Base>
      <Show when={params.id} fallback={<RoomList />} keyed>
        {(id) => <RoomDetail id={id} />}
      </Show>
    </Base>
  );
}

function RoomList() {
  const client = useClient();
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
      const [m, p] = await Promise.all([getRooms("/rooms"), getRooms("/rooms/public")]);
      setMine(m);
      setPub(p);
    } catch (error) {
      snackbar.show({ message: "加载房间失败" });
      console.error(error);
    } finally {
      setLoading(false);
    }
  }
  onMount(() => void refresh());

  async function join(room: RoomView) {
    try {
      await api().put(`/rooms/${room.id}/members/@me`, {});
      snackbar.show({ message: `已加入 ${room.name}` });
      await refresh();
    } catch (error) {
      snackbar.show({ message: (error as { type?: string })?.type === "NotFound" ? "房间不存在或需要邀请" : "加入失败" });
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
        <div style={{ flex: "1 1 auto" }} />
        <IconButton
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
          use:floating={{ tooltip: { placement: "bottom", content: "创建房间" } }}
        >
          <Symbol>add</Symbol>
        </IconButton>
      </Header>
      <main class={main()}>
        <div style={{ position: "relative", "min-height": 0 }}>
          <NavigationRail contained value={page} onValue={setPage}>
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
  const navigate = useNavigate();
  const snackbar = useSnackbar();
  const [room, setRoom] = createSignal<RoomView | undefined>();
  const [bundle, setBundle] = createSignal<string>();

  onMount(async () => {
    try {
      setRoom(await getRoom(props.id));
    } catch {
      snackbar.show({ message: "房间不存在或你没有权限查看" });
      navigate("/rooms");
    }
  });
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
      setRoom((await api().put(`/rooms/${props.id}/members/@me`, {})) as RoomView);
      snackbar.show({ message: "已加入房间" });
    } catch {
      snackbar.show({ message: "加入失败" });
    }
  }
  async function leave() {
    await api().delete(`/rooms/${props.id}/members/@me`);
    navigate("/rooms");
  }
  async function close() {
    await api().delete(`/rooms/${props.id}`);
    snackbar.show({ message: "房间已关闭" });
    navigate("/rooms");
  }
  async function showBundle() {
    try {
      const b = await api().get(`/rooms/${props.id}/members/@me/join-bundle`);
      setBundle(JSON.stringify(b, null, 2));
    } catch {
      snackbar.show({ message: "还没有加入房间" });
    }
  }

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
        <div use:scrollable style={{ padding: "16px 24px", display: "flex", "gap": "24px", "flex-wrap": "wrap", "align-content": "flex-start" }}>
          <div style={{ flex: "2 1 360px", "min-width": "0" }}>
            <div style={{ display: "flex", "gap": "8px", "align-items": "center", "flex-wrap": "wrap" }}>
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
            <h3 style={{ "font-size": "14px", color: "var(--md-sys-color-on-surface-variant)", "margin": "16px 0 4px" }}>成员</h3>
            <List>
              <For each={room()?.members ?? []}>
                {(m) => (
                  <ListItem>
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
                        {m.virtual_ip ?? "—"} · {stateOf(m) === "online" ? "在线" : stateOf(m) === "connecting" ? "连接中" : stateOf(m) === "offline" ? "离线" : "已加入，未连接"}
                      </Secondary>
                    </div>
                  </ListItem>
                )}
              </For>
            </List>
          </div>
          <div style={{ flex: "1 1 240px", display: "flex", "flex-direction": "column", gap: "10px", "align-items": "stretch" }}>
            <Show
              when={isMember()}
              fallback={<Button onPress={join}>加入房间</Button>}
            >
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