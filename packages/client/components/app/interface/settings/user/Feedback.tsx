import { useNavigate } from "@solidjs/router";
import { Match, Show, Switch } from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";
import { PublicChannelInvite } from "@stoat/lib";
import { styled } from "styled-system/jsx";

import { useClient } from "@revolt/client";
import { useInstance } from "@revolt/instance";
import { useModals } from "@revolt/modal";
import { CategoryButton, Column, Symbol } from "@revolt/ui";

import { useE7Config } from "../../../../../src/interface/E7Config";

/**
 * Feedback
 *
 * Where bug reports and feature requests go is the instance's choice
 * (/links set feedback / feedback-features); without any link the page just
 * points at the instance administrator. The Stoat Lounge cards only exist on
 * stoat.chat itself.
 */
export function Feedback() {
  const { t } = useLingui();
  const { openModal, pop } = useModals();
  const navigate = useNavigate();
  const client = useClient();
  const instance = useInstance();
  const { link, operatorName } = useE7Config();

  // configured targets; a card without a URL is not shown
  const feedback = () => link("feedback");
  const features = () => link("feedback_features");
  const hasCards = () => !!(feedback() || features());

  const showLoungeButton = instance.isStoat;
  const isInLounge =
    client()!.servers.get("01F7ZSBSFHQ8TA81725KQCSDDP") !== undefined;

  return (
    <Column gap="lg">
      <CategoryButton.Group>
        {/* <Link
          href="https://example.com"
          target="_blank"
        >
          <CategoryButton
            action="external"
            icon={<Symbol size={22}>view_kanban</Symbol>}
            onClick={() => void 0}
            description={<Trans>See what we're currently working on.</Trans>}
          >
            <Trans>Roadmap</Trans>
          </CategoryButton>
        </Link> */}
        <Show when={features()}>
          {(url) => (
            <Link href={url()} target="_blank" rel="noopener noreferrer">
              <CategoryButton
                action="external"
                icon={<Symbol size={22}>star</Symbol>}
                ignoreClick
                description={t`Suggest new features for ${operatorName()}.`}
              >
                <Trans>Submit feature suggestion</Trans>
              </CategoryButton>
            </Link>
          )}
        </Show>
        <Show when={feedback()}>
          {(url) => (
            <Link href={url()} target="_blank" rel="noopener noreferrer">
              <CategoryButton
                action="external"
                icon={<Symbol size={22}>bug_report</Symbol>}
                ignoreClick
                description={t`Report bugs to ${operatorName()}.`}
              >
                <Trans>Bug Tracker</Trans>
              </CategoryButton>
            </Link>
          )}
        </Show>
        <Switch fallback={null}>
          <Match when={showLoungeButton && isInLounge}>
            <CategoryButton
              onClick={() => {
                navigate("/server/01F7ZSBSFHQ8TA81725KQCSDDP");
                pop();
              }}
              description={
                <Trans>
                  You can report issues and discuss improvements with us
                  directly here.
                </Trans>
              }
              icon={<Symbol>groups_3</Symbol>}
            >
              <Trans>Go to the Stoat Lounge</Trans>
            </CategoryButton>
          </Match>
          <Match when={showLoungeButton && !isInLounge}>
            <CategoryButton
              onClick={() => {
                client()
                  .api.get("/invites/Testers")
                  .then((invite) => PublicChannelInvite.from(client(), invite))
                  .then((invite) => openModal({ type: "invite", invite }));
              }}
              description={
                <Trans>
                  You can report issues and discuss improvements with us
                  directly here.
                </Trans>
              }
              icon={<Symbol>groups_3</Symbol>}
            >
              <Trans>Join the Stoat Lounge</Trans>
            </CategoryButton>
          </Match>
        </Switch>
      </CategoryButton.Group>
      <Show when={!hasCards()}>
        <Note data-e7-feedback-note>
          {t`To give feedback, contact the instance administrator.`}
        </Note>
      </Show>
    </Column>
  );
}

/**
 * Link without decorations
 */
const Link = styled("a", {
  base: {
    textDecoration: "none",
  },
});

/**
 * Muted one-liner under the cards
 */
const Note = styled("p", {
  base: {
    margin: "0",
    padding: "0 8px",
    fontSize: "13px",
    color: "var(--md-sys-color-on-surface-variant)",
  },
});
