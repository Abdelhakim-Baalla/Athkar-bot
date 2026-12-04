/**
 * Discord API constants as plain values. We import only *types* from
 * discord-api-types (its ESM entry re-exports a CommonJS build, which the
 * Workers test runtime can't interop), so the Worker has zero runtime deps on it.
 */
import type * as D from "discord-api-types/v10";

export const InteractionType = {
  Ping: 1 as D.InteractionType.Ping,
  ApplicationCommand: 2 as D.InteractionType.ApplicationCommand,
  MessageComponent: 3 as D.InteractionType.MessageComponent,
  ApplicationCommandAutocomplete: 4 as D.InteractionType.ApplicationCommandAutocomplete,
  ModalSubmit: 5 as D.InteractionType.ModalSubmit,
} as const;

export const InteractionResponseType = {
  Pong: 1 as D.InteractionResponseType.Pong,
  ChannelMessageWithSource: 4 as D.InteractionResponseType.ChannelMessageWithSource,
  DeferredChannelMessageWithSource: 5 as D.InteractionResponseType.DeferredChannelMessageWithSource,
  DeferredMessageUpdate: 6 as D.InteractionResponseType.DeferredMessageUpdate,
  UpdateMessage: 7 as D.InteractionResponseType.UpdateMessage,
  ApplicationCommandAutocompleteResult: 8 as D.InteractionResponseType.ApplicationCommandAutocompleteResult,
} as const;

export const ComponentType = {
  ActionRow: 1 as D.ComponentType.ActionRow,
  Button: 2 as D.ComponentType.Button,
  StringSelect: 3 as D.ComponentType.StringSelect,
} as const;

export const ButtonStyle = {
  Primary: 1 as D.ButtonStyle.Primary,
  Secondary: 2 as D.ButtonStyle.Secondary,
  Success: 3 as D.ButtonStyle.Success,
  Danger: 4 as D.ButtonStyle.Danger,
  Link: 5 as D.ButtonStyle.Link,
} as const;
export type ButtonStyle = D.ButtonStyle;

export const MessageFlags = { Ephemeral: (1 << 6) as D.MessageFlags.Ephemeral } as const;

export const ApplicationCommandOptionType = {
  Subcommand: 1 as D.ApplicationCommandOptionType.Subcommand,
  SubcommandGroup: 2 as D.ApplicationCommandOptionType.SubcommandGroup,
  String: 3 as D.ApplicationCommandOptionType.String,
  Integer: 4 as D.ApplicationCommandOptionType.Integer,
  Boolean: 5 as D.ApplicationCommandOptionType.Boolean,
  User: 6 as D.ApplicationCommandOptionType.User,
  Channel: 7 as D.ApplicationCommandOptionType.Channel,
  Role: 8 as D.ApplicationCommandOptionType.Role,
} as const;

export const ApplicationIntegrationType = {
  GuildInstall: 0 as D.ApplicationIntegrationType.GuildInstall,
  UserInstall: 1 as D.ApplicationIntegrationType.UserInstall,
} as const;

export const InteractionContextType = {
  Guild: 0 as D.InteractionContextType.Guild,
  BotDM: 1 as D.InteractionContextType.BotDM,
  PrivateChannel: 2 as D.InteractionContextType.PrivateChannel,
} as const;

export const ChannelType = {
  GuildText: 0 as D.ChannelType.GuildText,
  GuildAnnouncement: 5 as D.ChannelType.GuildAnnouncement,
} as const;
