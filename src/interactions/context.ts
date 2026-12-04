import type {
  APIApplicationCommandInteractionDataOption,
  APIInteraction,
  APIInteractionResponse,
  APIMessageComponentInteraction,
} from "discord-api-types/v10";
import { ApplicationCommandOptionType, InteractionType, MessageFlags } from "../discord/constants.ts";
import { getSubs, guildSubId, userSubId, type Sub } from "../storage/db.ts";
import { DiscordRest } from "../discord/rest.ts";
import { NO_MENTIONS, respond, type MessageData } from "../discord/ui.ts";
import type { Env } from "../env.ts";
import { translator, type Translator } from "../i18n/strings.ts";
import { resolveLang, uiLang, type UiLang } from "../i18n/languages.ts";
import { SourceError } from "../content/quran.ts";

const MANAGE_GUILD = 1n << 5n;
const ADMINISTRATOR = 1n << 3n;

export type OptionValue = string | number | boolean;

export class Ctx {
  readonly i: APIInteraction;
  readonly env: Env;
  readonly exec: ExecutionContext;
  readonly rest: DiscordRest;
  readonly userId: string;
  readonly guildId: string | null;
  private settingsPromise?: Promise<{ user: Sub | null; guild: Sub | null }>;
  private langCache?: { lang: string; ui: UiLang; t: Translator };

  constructor(i: APIInteraction, env: Env, exec: ExecutionContext) {
    this.i = i;
    this.env = env;
    this.exec = exec;
    this.rest = new DiscordRest(env.DISCORD_TOKEN, env.DISCORD_APPLICATION_ID);
    this.userId = (i.member?.user ?? i.user)!.id;
    this.guildId = i.guild_id ?? null;
  }

  /** The user's and the server's saved settings, loaded once per interaction. */
  settings() {
    this.settingsPromise ??= (async () => {
      const ids = [userSubId(this.userId), ...(this.guildId ? [guildSubId(this.guildId)] : [])];
      const rows = await getSubs(this.env.DB, ids);
      return {
        user: rows.get(ids[0]!) ?? null,
        guild: this.guildId ? (rows.get(guildSubId(this.guildId)) ?? null) : null,
      };
    })();
    return this.settingsPromise;
  }

  /** Content language + UI translator. `explicit` (an option or a value carried in a button) wins. */
  async lang(explicit?: string | null) {
    if (explicit) return Ctx.langFrom(explicit, null, null);
    if (!this.langCache) {
      const { user, guild } = await this.settings();
      const locale = "locale" in this.i ? this.i.locale : undefined;
      this.langCache = Ctx.langFrom(user?.lang, guild?.lang, locale ?? this.i.guild_locale);
    }
    return this.langCache;
  }

  static langFrom(
    user: string | null | undefined,
    guild: string | null | undefined,
    locale: string | null | undefined,
  ) {
    const lang = resolveLang(user, guild, locale);
    const ui = uiLang(lang);
    return { lang, ui, t: translator(ui) };
  }

  /** Timezone used for "today" (streak days): the user's, else the server's, else UTC. */
  async timezone(): Promise<string> {
    const { user, guild } = await this.settings();
    return user?.tz && user.tz !== "UTC" ? user.tz : (guild?.tz ?? "UTC");
  }

  canManageGuild(): boolean {
    const perms = this.i.member?.permissions;
    if (!perms) return false;
    const bits = BigInt(perms);
    return (bits & MANAGE_GUILD) !== 0n || (bits & ADMINISTRATOR) !== 0n;
  }

  get customId(): string {
    return this.i.type === InteractionType.MessageComponent ? this.i.data.custom_id : "";
  }

  get selectValues(): string[] {
    const data = (this.i as APIMessageComponentInteraction).data as { values?: string[] };
    return data.values ?? [];
  }

  /** Whether the button's message was created by this same user's command (so we may edit it in place). */
  get isOwnMessage(): boolean {
    if (this.i.type !== InteractionType.MessageComponent) return false;
    const msg = this.i.message;
    // Only the viewer can press buttons on an ephemeral message.
    if ((msg.flags ?? 0) & MessageFlags.Ephemeral) return true;
    const owner = msg.interaction_metadata?.user?.id ?? msg.interaction?.user?.id;
    return owner === this.userId;
  }

  get subcommand(): string | null {
    if (
      this.i.type !== InteractionType.ApplicationCommand &&
      this.i.type !== InteractionType.ApplicationCommandAutocomplete
    )
      return null;
    const first = (this.i.data as { options?: APIApplicationCommandInteractionDataOption[] }).options?.[0];
    return first?.type === ApplicationCommandOptionType.Subcommand ? first.name : null;
  }

  /** Flattened options (subcommand options included). */
  get options(): Record<string, OptionValue> {
    if (
      this.i.type !== InteractionType.ApplicationCommand &&
      this.i.type !== InteractionType.ApplicationCommandAutocomplete
    )
      return {};
    const out: Record<string, OptionValue> = {};
    const walk = (opts?: APIApplicationCommandInteractionDataOption[]) => {
      for (const o of opts ?? []) {
        if ("options" in o) walk(o.options as APIApplicationCommandInteractionDataOption[]);
        else if ("value" in o && o.value !== undefined) out[o.name] = o.value as OptionValue;
      }
    };
    walk((this.i.data as { options?: APIApplicationCommandInteractionDataOption[] }).options);
    return out;
  }

  /** Name of the option currently being autocompleted, and its partial value. */
  get focused(): { name: string; value: string } {
    let found = { name: "", value: "" };
    const walk = (opts?: APIApplicationCommandInteractionDataOption[]) => {
      for (const o of opts ?? []) {
        if ("options" in o) walk(o.options as APIApplicationCommandInteractionDataOption[]);
        else if ("focused" in o && o.focused) found = { name: o.name, value: String(o.value ?? "") };
      }
    };
    if (this.i.type === InteractionType.ApplicationCommandAutocomplete) walk(this.i.data.options);
    return found;
  }

  /**
   * Acknowledge now (Discord requires a reply within 3s) and finish the work in
   * the background, then edit the original response. Content-source failures
   * become a friendly message instead of a silent "interaction failed".
   */
  defer(ack: APIInteractionResponse, work: () => Promise<MessageData>): APIInteractionResponse {
    this.exec.waitUntil(
      (async () => {
        let body: MessageData;
        try {
          body = await work();
        } catch (err) {
          console.error("deferred work failed", err);
          const { t } = await this.lang().catch(() => Ctx.langFrom(null, null, null));
          body = {
            content:
              err instanceof SourceError
                ? `⚠️ ${t("error_source", { source: err.source })}`
                : `⚠️ ${t("error_generic")}`,
            embeds: [],
            components: [],
          };
        }
        const { flags: _flags, ...rest } = body as MessageData & { flags?: number };
        const res = await this.rest.editOriginal(this.i.token, { allowed_mentions: NO_MENTIONS, ...rest } as never);
        if (!res.ok) console.error("editOriginal failed", res.status, JSON.stringify(res.data));
      })(),
    );
    return ack;
  }

  /** Reply privately with a short text. */
  async whisper(key: Parameters<Translator>[0], vars?: Record<string, string | number>) {
    const { t } = await this.lang();
    return respond.message({ content: t(key, vars) }, true);
  }
}
