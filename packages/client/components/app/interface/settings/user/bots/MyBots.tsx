import { ErrorBoundary, For, Show, Suspense } from "solid-js";

import { Trans } from "@lingui/solid/macro";

import { useClient } from "@revolt/client";
import { createOwnBotsResource } from "@revolt/client/resources";
import { useModals } from "@revolt/modal";
import {
  Avatar,
  CategoryButton,
  CircularProgress,
  Column,
  Symbol,
} from "@revolt/ui";

import { useSettingsNavigation } from "../../Settings";

/**
 * Bot developer documentation (build-time VITE_DEVELOPER_DOCS_URL). The API
 * is the same as upstream's but the docs are Stoat's; an instance without its
 * own copy hides the entry instead of sending people to stoat.chat.
 */
const DEVELOPER_DOCS_URL = import.meta.env.VITE_DEVELOPER_DOCS_URL as
  | string
  | undefined;

/**
 * View all owned bots
 */
export function MyBots() {
  return (
    <Column gap="lg">
      <CreateBot />
      <ListBots />
    </Column>
  );
}

/**
 * Prompt to create a new bot
 */
function CreateBot() {
  const client = useClient();
  const { openModal } = useModals();
  const { navigate } = useSettingsNavigation();

  return (
    <CategoryButton.Group>
      <CategoryButton
        action="chevron"
        icon={<Symbol size={22}>smart_toy</Symbol>}
        onClick={() =>
          openModal({
            type: "create_bot",
            client: client(),
            onCreate(bot) {
              navigate(`bots/${bot.id}`);
            },
          })
        }
        description={
          <Trans>
            You agree that your bot is subject to the Acceptable Usage Policy.
          </Trans>
        }
      >
        <Trans>Create Bot</Trans>
      </CategoryButton>
      <Show when={DEVELOPER_DOCS_URL}>
        <CategoryButton
          action="external"
          icon={<Symbol size={22}>library_books</Symbol>}
          onClick={() =>
            window.open(DEVELOPER_DOCS_URL, "_blank", "noopener,noreferrer")
          }
          description={
            <Trans>Learn more about how to create bots on this platform.</Trans>
          }
        >
          <Trans>Developer Documentation</Trans>
        </CategoryButton>
      </Show>
    </CategoryButton.Group>
  );
}

/**
 * List owned bots by current user
 */
function ListBots() {
  const { navigate } = useSettingsNavigation();
  const bots = createOwnBotsResource();

  return (
    <ErrorBoundary fallback="Failed to load bots...">
      <Suspense fallback={<CircularProgress />}>
        <CategoryButton.Group>
          <For each={bots.data}>
            {(bot) => (
              <CategoryButton
                icon={
                  <Avatar
                    src={bot.user!.animatedAvatarURL}
                    size={24}
                    fallback={bot.user!.displayName}
                  />
                }
                onClick={() => navigate(`bots/${bot.id}`)}
                action="chevron"
                // description={bot.id}
              >
                {bot.user!.displayName}
              </CategoryButton>
            )}
          </For>
        </CategoryButton.Group>
      </Suspense>
    </ErrorBoundary>
  );
}
