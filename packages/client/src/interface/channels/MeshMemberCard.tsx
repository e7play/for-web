/**
 * e7: mesh member management card.
 *
 * Opens from a member row in the mesh section of the channel sidebar (same gesture as
 * the user card). Shows who the member is and how they are connected; managers (server
 * owner / instance admin — `can_manage` on the channel's mesh info) also get the actions:
 * kick (they may re-join), ban from joining for a while or for good, and lift a ban.
 * Every action answers with the refreshed member list (see meshMemberAction).
 */
import { createSignal, For, Show } from "solid-js";

import { useLingui } from "@lingui/solid/macro";
import { useClient } from "@revolt/client";
import { userInformation } from "@revolt/markdown/users";
import { useModals } from "@revolt/modal";
import { Avatar, Button, Symbol, Username } from "@revolt/ui";
import { styled } from "styled-system/jsx";

import { CopyIpButton } from "./CopyIpButton";
import {
  type MeshMemberAction,
  errorText,
  meshFor,
  meshMemberAction,
  stateLabel,
} from "./MeshBridge";

/** Ban lengths offered; 0 = permanent (the backend stores a far-future instant for it). */
const BAN_MINUTES = [10, 60, 60 * 24, 60 * 24 * 7, 0];

export function MeshMemberCard(props: {
  channelId: string;
  userId: string;
  onClose: () => void;
}) {
  const client = useClient();
  const { t } = useLingui();
  const { openModal } = useModals();
  const [busy, setBusy] = createSignal(false);
  const [confirming, setConfirming] = createSignal<{
    action: MeshMemberAction;
    minutes?: number;
  }>();
  const [error, setError] = createSignal<string>();

  const info = () => meshFor(props.channelId);
  const member = () => info()?.members?.find((m) => m.user_id === props.userId);
  const user = () => client().users.get(props.userId);
  const serverMember = () =>
    client().channels.get(props.channelId)?.serverId
      ? client().serverMembers.get(
          client().channels.get(props.channelId)!.serverId + props.userId,
        )
      : undefined;
  const profile = () => userInformation(user(), serverMember());
  const me = () => client().user?.id === props.userId;
  const canManage = () => !!info()?.can_manage && !me();
  const banned = () => member()?.state === "banned";
  const online = () =>
    member()?.state === "online" || member()?.state === "connecting";
  const permanent = (until?: string) => !!until && until.startsWith("9999");
  const banLabel = (minutes: number) =>
    minutes === 0
      ? t`Permanent`
      : minutes < 60
        ? t`${minutes} minutes`
        : minutes < 60 * 24
          ? t`${minutes / 60} hours`
          : t`${minutes / 60 / 24} days`;

  const run = async (action: MeshMemberAction, minutes?: number) => {
    setBusy(true);
    setError(undefined);
    try {
      await meshMemberAction(
        client().api as unknown as import("./MeshBridge").Http,
        props.channelId,
        props.userId,
        action,
        minutes,
      );
      setConfirming(undefined);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const openProfile = () => {
    if (!user()) return;
    openModal({ type: "user_profile", user: user()!, member: serverMember() });
    props.onClose();
  };

  return (
    <Card
      data-e7-mesh-card={props.userId}
      data-can-manage={canManage() ? "1" : "0"}
      on:pointerdown={(e) => e.preventDefault()}
    >
      <Header>
        <Avatar src={profile().avatar} size={48} />
        <Names>
          <Username username={profile().username} colour={profile().colour!} />
          <Show when={user()?.username}>
            <span
              style={{
                color: "var(--md-sys-color-on-surface-variant)",
                "font-size": "12px",
              }}
            >
              @{user()!.username}
            </span>
          </Show>
        </Names>
      </Header>

      <Row>
        <Symbol size={16}>lan</Symbol>
        <span
          data-e7-mesh-card-state={member()?.state ?? "unknown"}
          style={{ color: banned() ? "var(--md-sys-color-error)" : undefined }}
        >
          {member()
            ? banned()
              ? t`Banned`
              : stateLabel(
                  member()!.state === "joined" ? "connecting" : member()!.state,
                )
            : t`Not in the mesh network`}
        </span>
        <Show when={online() && member()?.virtual_ip}>
          <span style={{ "font-variant-numeric": "tabular-nums" }}>
            {member()!.virtual_ip}
          </span>
          <CopyIpButton ip={member()!.virtual_ip!} />
        </Show>
      </Row>
      <Show when={banned() && member()?.banned_until}>
        <Row>
          <Symbol size={16}>block</Symbol>
          <span>
            {permanent(member()!.banned_until)
              ? t`Banned from joining permanently`
              : t`Banned from joining until ${new Date(member()!.banned_until!).toLocaleString()}`}
          </span>
        </Row>
      </Show>

      <Show when={canManage()}>
        <Divider />
        <Show
          when={confirming()}
          fallback={
            <>
              <Row wrap>
                <Show when={banned()}>
                  <Button
                    variant="filled"
                    isDisabled={busy()}
                    onPress={() => void run("unban")}
                  >
                    {t`Lift the ban`}
                  </Button>
                </Show>
                <Show when={!banned()}>
                  <Button
                    variant="outlined"
                    isDisabled={busy()}
                    onPress={() => setConfirming({ action: "kick" })}
                  >
                    {t`Kick from mesh`}
                  </Button>
                </Show>
              </Row>
              <Show when={!banned()}>
                <div>
                  <div
                    style={{
                      color: "var(--md-sys-color-on-surface-variant)",
                      "font-size": "12px",
                      "margin-bottom": "6px",
                    }}
                  >
                    {t`Ban from joining`}
                  </div>
                  <Row wrap data-e7-mesh-ban-choices>
                    <For each={BAN_MINUTES}>
                      {(minutes) => (
                        <Button
                          variant="text"
                          isDisabled={busy()}
                          onPress={() =>
                            setConfirming({ action: "ban", minutes })
                          }
                        >
                          {banLabel(minutes)}
                        </Button>
                      )}
                    </For>
                  </Row>
                </div>
              </Show>
              <Show
                when={info()?.provider === "easytier" && online() && !banned()}
              >
                <Hint>
                  {t`EasyTier channels share one secret: cutting a connected member reconnects everyone else within about 30 seconds.`}
                </Hint>
              </Show>
            </>
          }
        >
          <Warn>
            <div>
              {confirming()!.action === "kick"
                ? t`Kick this member off the network? They can join again right away.`
                : t`Kick this member off the network and stop them from joining again for ${banLabel(confirming()!.minutes ?? 0)}?`}
            </div>
            <Row wrap>
              <Button
                variant="filled"
                isDisabled={busy()}
                data-e7-mesh-confirm={confirming()!.action}
                onPress={() =>
                  void run(confirming()!.action, confirming()!.minutes)
                }
              >
                {confirming()!.action === "kick" ? t`Kick` : t`Ban`}
              </Button>
              <Button
                variant="text"
                isDisabled={busy()}
                onPress={() => setConfirming(undefined)}
              >
                {t`Cancel`}
              </Button>
            </Row>
          </Warn>
        </Show>
      </Show>

      <Show when={!canManage()}>
        <Button variant="text" isDisabled={!user()} onPress={openProfile}>
          {t`View profile`}
        </Button>
      </Show>
      <Show when={error()}>
        <div
          data-e7-mesh-card-error
          style={{ color: "var(--md-sys-color-error)" }}
        >
          {error()}
        </div>
      </Show>
    </Card>
  );
}

const Card = styled("div", {
  base: {
    width: "320px",
    padding: "var(--gap-md)",
    display: "flex",
    flexDirection: "column",
    gap: "12px",
    fontSize: "13px",
    lineHeight: 1.45,
    color: "var(--md-sys-color-on-surface)",
    background: "var(--md-sys-color-surface-container-high)",
    boxShadow: "var(--md-sys-elevation-2)",
    borderRadius: "var(--borderRadius-xl)",
  },
});
const Header = styled("div", {
  base: { display: "flex", alignItems: "center", gap: "var(--gap-md)" },
});
const Names = styled("div", {
  base: { display: "flex", flexDirection: "column", minWidth: 0, gap: "2px" },
});
const Row = styled("div", {
  base: { display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" },
  variants: { wrap: { true: {}, false: { flexWrap: "nowrap" } } },
});
const Divider = styled("div", {
  base: { height: "1px", background: "var(--md-sys-color-outline-variant)" },
});
const Warn = styled("div", {
  base: {
    padding: "10px 12px",
    borderRadius: "10px",
    display: "flex",
    flexDirection: "column",
    gap: "10px",
    background: "var(--md-sys-color-error-container)",
    color: "var(--md-sys-color-on-error-container)",
  },
});
const Hint = styled("div", {
  base: { fontSize: "12px", color: "var(--md-sys-color-on-surface-variant)" },
});
