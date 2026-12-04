import { createFormControl, createFormGroup } from "solid-forms";
import { For, Show, createMemo, createSignal } from "solid-js";

import { Dialog, Form2 } from "@revolt/ui";
import { useModals } from "..";
import { Modals } from "../types";

type Scope = "public" | "invite" | "server";

/**
 * e7: create a networking room (public / invite / server-only).
 */
export function CreateRoomModal(
  props: { show: boolean; onClose: () => void } & Modals & {
    type: "create_room";
  },
) {
  const { showError } = useModals();
  const client = () => props.client;
  const group = createFormGroup({
    name: createFormControl("", { required: true }),
    description: createFormControl(""),
    game: createFormControl(""),
    max_members: createFormControl("8"),
  });
  const [scope, setScope] = createSignal<Scope>("public");
  const [region, setRegion] = createSignal("cn");
  const [server, setServer] = createSignal("");
  const [channel, setChannel] = createSignal("");
  const [submitting, setSubmitting] = createSignal(false);

  const servers = createMemo(() => [...client().servers.values()]);
  const channels = createMemo(() => {
    const id = server();
    if (!id) return [];
    return (client().servers.get(id)?.channels ?? []).filter(
      (c) => c.type === "TextChannel",
    );
  });

  async function onSubmit() {
    if (submitting()) return;
    const name = group.controls.name.value.trim();
    if (!name) return;
    setSubmitting(true);
    try {
      const max = Math.min(253, Math.max(2, Number(group.controls.max_members.value) || 8));
      const scopeBody =
        scope() === "server"
          ? { type: "server", server: server(), ...(channel() ? { channel: channel() } : {}) }
          : { type: scope() };
      const room = (await client().api.post(`/rooms` as never, {
        name,
        description: group.controls.description.value.trim() || undefined,
        game: group.controls.game.value.trim() || undefined,
        region: region(),
        scope: scopeBody,
        max_members: max,
      } as never)) as { id: string };
      props.onClose();
      props.onCreated?.(room.id);
    } catch (error) {
      showError(error);
    } finally {
      setSubmitting(false);
    }
  }

  const selectStyle = {
    padding: "6px 8px",
    "border-radius": "8px",
    border: "1px solid var(--md-sys-color-outline-variant)",
    background: "var(--md-sys-color-surface-container-low)",
    color: "var(--md-sys-color-on-surface)",
    "font-size": "14px",
  };
  const ScopeButton = (p: { value: Scope; label: string }) => (
    <button
      type="button"
      onClick={() => setScope(p.value)}
      style={{
        flex: "1",
        padding: "8px",
        "border-radius": "8px",
        cursor: "pointer",
        border:
          scope() === p.value
            ? "1px solid var(--md-sys-color-primary)"
            : "1px solid var(--md-sys-color-outline-variant)",
        background:
          scope() === p.value
            ? "var(--md-sys-color-primary-container)"
            : "transparent",
        color: "var(--md-sys-color-on-surface)",
      }}
    >
      {p.label}
    </button>
  );

  return (
    <Dialog
      show={props.show}
      onClose={props.onClose}
      title="创建房间"
      actions={[
        { text: "取消" },
        {
          text: "创建房间",
          onClick: () => {
            onSubmit();
            return false;
          },
          isDisabled: !Form2.canSubmit(group) || submitting(),
        },
      ]}
      isDisabled={submitting()}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        style={{ display: "flex", "flex-direction": "column", gap: "12px" }}
      >
        <Form2.TextField
          name="name"
          control={group.controls.name}
          label="房间名"
          placeholder="帕鲁开黑"
          maxlength={32}
        />
        <Form2.TextField
          name="description"
          control={group.controls.description}
          label="描述（可选）"
          placeholder="一句话说明"
          maxlength={200}
        />
        <div style={{ display: "flex", gap: "12px" }}>
          <div style={{ flex: "1" }}>
            <Form2.TextField
              name="game"
              control={group.controls.game}
              label="游戏（可选）"
              placeholder="Palworld"
              maxlength={32}
            />
          </div>
          <div style={{ width: "110px" }}>
            <Form2.TextField
              name="max_members"
              control={group.controls.max_members}
              label="人数上限"
              type="number"
              inputmode="numeric"
            />
          </div>
        </div>
        <div>
          <div style={{ "font-size": "13px", "margin-bottom": "6px", color: "var(--md-sys-color-on-surface-variant)" }}>
            区域
          </div>
          <div style={{ display: "flex", gap: "8px" }}>
            {(["cn", "intl"] as const).map((r) => (
              <button
                type="button"
                onClick={() => setRegion(r)}
                style={{
                  flex: "1",
                  padding: "8px",
                  "border-radius": "8px",
                  cursor: "pointer",
                  border:
                    region() === r
                      ? "1px solid var(--md-sys-color-primary)"
                      : "1px solid var(--md-sys-color-outline-variant)",
                  background:
                    region() === r ? "var(--md-sys-color-primary-container)" : "transparent",
                  color: "var(--md-sys-color-on-surface)",
                }}
              >
                {r === "cn" ? "国内" : "海外"}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div style={{ "font-size": "13px", "margin-bottom": "6px", color: "var(--md-sys-color-on-surface-variant)" }}>
            谁可以加入
          </div>
          <div style={{ display: "flex", gap: "8px" }}>
            <ScopeButton value="public" label="🌍 公开" />
            <ScopeButton value="invite" label="🔒 仅邀请" />
            <ScopeButton value="server" label="🖥️ 某服务器" />
          </div>
        </div>
        <Show when={scope() === "server"}>
          <div style={{ display: "flex", gap: "12px" }}>
            <select style={{ ...selectStyle, flex: "1" }} onChange={(e) => setServer(e.currentTarget.value)}>
              <option value="">选择服务器…</option>
              <For each={servers()}>
                {(s) => <option value={s.id}>{s.name}</option>}
              </For>
            </select>
            <select
              style={{ ...selectStyle, flex: "1" }}
              onChange={(e) => setChannel(e.currentTarget.value)}
            >
              <option value="">频道（可选）</option>
              <For each={channels()}>
                {(c) => <option value={c.id}># {c.name}</option>}
              </For>
            </select>
          </div>
        </Show>
        <div style={{ "font-size": "12px", color: "var(--md-sys-color-on-surface-variant)" }}>
          房间会分配一个虚拟局域网（10.127.x.0/24），真正连进去需要桌面端。
        </div>
      </form>
    </Dialog>
  );
}
