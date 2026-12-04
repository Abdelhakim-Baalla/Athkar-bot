import type {
  APIActionRowComponent,
  APIButtonComponent,
  APIComponentInMessageActionRow,
  APIEmbed,
  APIInteractionResponse,
  APIInteractionResponseCallbackData,
  APIApplicationCommandOptionChoice,
  APISelectMenuOption,
  APIStringSelectComponent,
} from "discord-api-types/v10";
import { ButtonStyle, ComponentType, InteractionResponseType, MessageFlags } from "./constants.ts";

export const COLORS = {
  green: 0x1f8a70,
  gold: 0xc9a227,
  dawn: 0xf2a65a,
  night: 0x3b4a8c,
  teal: 0x2a9d8f,
  rose: 0xb5485d,
  gray: 0x5c6670,
} as const;

export type Row = APIActionRowComponent<APIComponentInMessageActionRow>;
export type MessageData = APIInteractionResponseCallbackData;

/** Never ping anyone unless a handler explicitly opts in. */
export const NO_MENTIONS = { parse: [] as never[] };

export function button(
  customId: string,
  label: string,
  opts: { style?: ButtonStyle; emoji?: string; disabled?: boolean } = {},
): APIButtonComponent {
  return {
    type: ComponentType.Button,
    custom_id: customId,
    label: label.slice(0, 80),
    style: (opts.style ?? ButtonStyle.Secondary) as typeof ButtonStyle.Secondary,
    ...(opts.emoji ? { emoji: { name: opts.emoji } } : {}),
    ...(opts.disabled ? { disabled: true } : {}),
  };
}

export function linkButton(url: string, label: string, emoji?: string): APIButtonComponent {
  return {
    type: ComponentType.Button,
    style: ButtonStyle.Link,
    url,
    label: label.slice(0, 80),
    ...(emoji ? { emoji: { name: emoji } } : {}),
  };
}

export function select(
  customId: string,
  placeholder: string,
  options: APISelectMenuOption[],
  opts: { disabled?: boolean } = {},
): APIStringSelectComponent {
  return {
    type: ComponentType.StringSelect,
    custom_id: customId,
    placeholder: placeholder.slice(0, 150),
    options: options.slice(0, 25),
    ...(opts.disabled ? { disabled: true } : {}),
  };
}

export function row(...components: APIComponentInMessageActionRow[]): Row {
  return { type: ComponentType.ActionRow, components: components.slice(0, 5) };
}

export const progressBar = (done: number, total: number, width = 12): string => {
  const filled = total <= 0 ? width : Math.max(0, Math.min(width, Math.round((done / total) * width)));
  return "▰".repeat(filled) + "▱".repeat(width - filled);
};

export const truncate = (text: string, max: number): string =>
  text.length <= max ? text : text.slice(0, Math.max(0, max - 1)).trimEnd() + "…";

/** Split long text into pieces of at most `max` characters, preferring line/word boundaries. */
export function chunk(text: string, max = 1024): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    let cut = rest.lastIndexOf("\n", max);
    if (cut < max * 0.5) cut = rest.lastIndexOf(" ", max);
    if (cut < max * 0.5) cut = max;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

/** Add long text as consecutive embed fields (first one named, the rest continued). */
export function textFields(name: string, text: string, maxFields = 4): NonNullable<APIEmbed["fields"]> {
  const pieces = chunk(text, 1024);
  const fields = pieces.slice(0, maxFields).map((value, i) => ({ name: i === 0 ? name : "​", value }));
  if (pieces.length > maxFields && fields.length) {
    const last = fields[fields.length - 1]!;
    last.value = truncate(last.value, 1020) + " …";
  }
  return fields;
}

/** Discord timestamp markup, rendered in each viewer's own timezone. */
export const ts = (unixSeconds: number, style: "t" | "T" | "d" | "D" | "f" | "F" | "R" = "t") =>
  `<t:${Math.floor(unixSeconds)}:${style}>`;

// ---- interaction responses -------------------------------------------------

export const respond = {
  pong: (): APIInteractionResponse => ({ type: InteractionResponseType.Pong }),
  message: (data: MessageData, ephemeral = false): APIInteractionResponse => ({
    type: InteractionResponseType.ChannelMessageWithSource,
    data: { allowed_mentions: NO_MENTIONS, ...data, ...(ephemeral ? { flags: MessageFlags.Ephemeral } : {}) },
  }),
  update: (data: MessageData): APIInteractionResponse => ({
    type: InteractionResponseType.UpdateMessage,
    data: { allowed_mentions: NO_MENTIONS, ...data },
  }),
  defer: (ephemeral = false): APIInteractionResponse => ({
    type: InteractionResponseType.DeferredChannelMessageWithSource,
    ...(ephemeral ? { data: { flags: MessageFlags.Ephemeral } } : {}),
  }),
  deferUpdate: (): APIInteractionResponse => ({ type: InteractionResponseType.DeferredMessageUpdate }),
  choices: (choices: APIApplicationCommandOptionChoice[]): APIInteractionResponse => ({
    type: InteractionResponseType.ApplicationCommandAutocompleteResult,
    data: { choices: choices.slice(0, 25).map((c) => ({ ...c, name: truncate(c.name, 100) })) },
  }),
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json;charset=UTF-8" } });
