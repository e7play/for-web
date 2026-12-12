import { Match, Show, Switch } from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";
import { PublicChannelInvite } from "@stoat/lib";
import { cva } from "styled-system/css";
import { styled } from "styled-system/jsx";

import { IS_DEV, useClient } from "@revolt/client";
import { useInstance } from "@revolt/instance";
import { useModals } from "@revolt/modal";
import { useNavigate } from "@revolt/routing";
import {
  Button,
  CategoryButton,
  Column,
  Header,
  main,
  Symbol,
  typography,
} from "@revolt/ui";

import { HeaderIcon } from "./common/CommonHeader";
import { useE7Config } from "./E7Config";

/**
 * Base layout of the home page (i.e. the header/background)
 */
const Base = styled("div", {
  base: {
    width: "100%",
    display: "flex",
    flexDirection: "column",

    color: "var(--md-sys-color-on-surface)",
  },
});

/**
 * Layout of the content as a whole
 */
const content = cva({
  base: {
    ...main.raw(),

    padding: "48px 0",

    gap: "32px",
    alignItems: "center",
    justifyContent: "center",
  },
});

/**
 * Layout of the buttons
 */
const Buttons = styled("div", {
  base: {
    gap: "8px",
    padding: "8px",
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "center",
    borderRadius: "var(--borderRadius-lg)",

    color: "var(--md-sys-color-on-surface-variant)",
    background: "var(--md-sys-color-surface-variant)",
  },
});

/**
 * The instance's platform name where the upstream wordmark used to be.
 * Comes from the instance config (default "E7 Play").
 */
const BrandWordmark = styled("h1", {
  base: {
    ...typography.raw({ class: "display", size: "medium" }),

    margin: "0",
    fontWeight: 600,
    letterSpacing: "-0.01em",
    userSelect: "none",

    color: "var(--md-sys-color-on-surface)",
  },
});

/**
 * Make sure the columns are separated
 */
const SeparatedColumn = styled(Column, {
  base: {
    justifyContent: "stretch",
    marginInline: "0.25em",
    width: "260px",
    "& > *": {
      flexGrow: 1,
    },
  },
});

/**
 * Home page
 */
export function HomePage() {
  const { t } = useLingui();
  const { openModal } = useModals();
  const navigate = useNavigate();
  const client = useClient();
  const instance = useInstance();
  const { brandName, link, operatorName } = useE7Config();

  // check if we're stoat.chat; if so, check if the user is in the Lounge
  const showLoungeButton = instance.isStoat;
  const isInLounge =
    client()!.servers.get("01F7ZSBSFHQ8TA81725KQCSDDP") !== undefined;

  // donation page of the instance operator; hidden when the instance has none
  const donate = () => link("donate");

  return (
    <Base>
      <Header placement="primary">
        <HeaderIcon>
          <Symbol size={22} fill>
            home
          </Symbol>
        </HeaderIcon>
        <Trans>Home</Trans>
      </Header>
      <div use:scrollable={{ class: content() }}>
        <Column>
          <BrandWordmark data-e7-brand>{brandName()}</BrandWordmark>
        </Column>
        <Buttons>
          <SeparatedColumn>
            <CategoryButton
              onClick={() =>
                openModal({
                  type: "create_group_or_server",
                  client: client()!,
                })
              }
              description={
                <Trans>
                  Invite all of your friends, some cool bots, and throw a big
                  party.
                </Trans>
              }
              icon={<Symbol fill>add_circle</Symbol>}
            >
              <Trans>Create a group or server</Trans>
            </CategoryButton>
            <Switch fallback={null}>
              <Match when={showLoungeButton && isInLounge}>
                <CategoryButton
                  onClick={() => navigate("/server/01F7ZSBSFHQ8TA81725KQCSDDP")}
                  description={
                    <Trans>
                      You can report issues and discuss improvements with us
                      directly here.
                    </Trans>
                  }
                  icon={<Symbol fill>groups_3</Symbol>}
                >
                  <Trans>Go to the Stoat Lounge</Trans>
                </CategoryButton>
              </Match>
              <Match when={showLoungeButton && !isInLounge}>
                <CategoryButton
                  onClick={() => {
                    client()
                      .api.get("/invites/Testers")
                      .then((invite) =>
                        PublicChannelInvite.from(client(), invite),
                      )
                      .then((invite) => openModal({ type: "invite", invite }));
                  }}
                  description={
                    <Trans>
                      You can report issues and discuss improvements with us
                      directly here.
                    </Trans>
                  }
                  icon={<Symbol fill>groups_3</Symbol>}
                >
                  <Trans>Join the Stoat Lounge</Trans>
                </CategoryButton>
              </Match>
            </Switch>
            <Show when={donate()}>
              {(url) => (
                <CategoryButton
                  variant="tertiary"
                  onClick={() => window.open(url(), "_blank", "noopener")}
                  description={
                    <Trans>Support the project by donating - thank you!</Trans>
                  }
                  icon={<Symbol fill>payments</Symbol>}
                >
                  {t`Donate to ${operatorName()}`}
                </CategoryButton>
              )}
            </Show>
          </SeparatedColumn>
          <SeparatedColumn>
            <Show when={instance.isStoat}>
              <CategoryButton
                onClick={() => navigate("/discover")}
                description={
                  <Trans>
                    Find a community based on your hobbies or interests.
                  </Trans>
                }
                icon={<Symbol fill>explore</Symbol>}
              >
                <Trans>Discover {brandName()}</Trans>
              </CategoryButton>
            </Show>
            <CategoryButton
              onClick={() =>
                openModal({
                  type: "settings",
                  config: "user",
                  context: { page: "feedback" },
                })
              }
              description={
                <Trans>
                  Let us know how we can improve our app by giving us feedback.
                </Trans>
              }
              icon={
                <Symbol size={22} fill>
                  rate_review
                </Symbol>
              }
            >
              {t`Give feedback to ${operatorName()}`}
            </CategoryButton>
            <CategoryButton
              onClick={() => openModal({ type: "settings", config: "user" })}
              description={
                <Trans>
                  You can also click the gear icon in the bottom left.
                </Trans>
              }
              icon={<Symbol fill>settings</Symbol>}
            >
              <Trans>Open settings</Trans>
            </CategoryButton>
          </SeparatedColumn>
        </Buttons>
        <Show when={IS_DEV}>
          <Button onPress={() => navigate("/dev")}>
            Open Development Page
          </Button>
        </Show>
      </div>
    </Base>
  );
}
