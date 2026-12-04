import type { APIInteraction, APIInteractionResponse } from "discord-api-types/v10";
import { InteractionType } from "../discord/constants.ts";
import { athkarCommand, athkarComponent, duaAutocomplete, duaCommand } from "../commands/athkar.ts";
import { languageAutocomplete } from "../commands/common.ts";
import { hadithAutocomplete, hadithCommand, hadithComponent } from "../commands/hadith.ts";
import { khatmaCommand, khatmaComponent } from "../commands/khatma.ts";
import { aboutCommand, helpCommand, meCommand, meComponent } from "../commands/me.ts";
import { cityAutocomplete, prayerCommand } from "../commands/prayer.ts";
import { verseAutocomplete, verseCommand, verseComponent } from "../commands/quran.ts";
import { configComponent, remindCommand, settingsCommand, setupCommand } from "../commands/setup.ts";
import { tasbihCommand, tasbihComponent } from "../commands/tasbih.ts";
import { Ctx } from "./context.ts";
import { respond } from "../discord/ui.ts";
import type { Env } from "../env.ts";

type Handler = (ctx: Ctx) => Promise<APIInteractionResponse>;

const COMMANDS: Record<string, Handler> = {
  athkar: athkarCommand,
  dua: duaCommand,
  verse: verseCommand,
  hadith: hadithCommand,
  prayer: prayerCommand,
  tasbih: tasbihCommand,
  khatma: khatmaCommand,
  setup: setupCommand,
  remind: remindCommand,
  settings: settingsCommand,
  me: meCommand,
  help: helpCommand,
  about: aboutCommand,
};

/** Component custom_ids are "<prefix>:…" */
const COMPONENTS: Record<string, Handler> = {
  ath: athkarComponent,
  qv: verseComponent,
  hd: hadithComponent,
  tsb: tasbihComponent,
  kh: khatmaComponent,
  cfg: configComponent,
  me: meComponent,
};

function autocomplete(ctx: Ctx, command: string): Promise<APIInteractionResponse> {
  switch (ctx.focused.name) {
    case "city":
      return cityAutocomplete(ctx);
    case "language":
      return languageAutocomplete(ctx);
    case "surah":
      return verseAutocomplete(ctx);
    case "topic":
      return command === "dua" ? duaAutocomplete(ctx) : hadithAutocomplete(ctx);
    default:
      return Promise.resolve(respond.choices([]));
  }
}

export async function handleInteraction(
  i: APIInteraction,
  env: Env,
  exec: ExecutionContext,
): Promise<APIInteractionResponse> {
  if (i.type === InteractionType.Ping) return respond.pong();
  const ctx = new Ctx(i, env, exec);
  try {
    switch (i.type) {
      case InteractionType.ApplicationCommand: {
        const handler = COMMANDS[i.data.name];
        return handler ? await handler(ctx) : await ctx.whisper("unknown_action");
      }
      case InteractionType.MessageComponent: {
        const handler = COMPONENTS[i.data.custom_id.split(":")[0]!];
        return handler ? await handler(ctx) : await ctx.whisper("unknown_action");
      }
      case InteractionType.ApplicationCommandAutocomplete:
        return await autocomplete(ctx, i.data.name);
      default:
        return await ctx.whisper("unknown_action");
    }
  } catch (err) {
    console.error("interaction failed", i.type, err);
    if (i.type === InteractionType.ApplicationCommandAutocomplete) return respond.choices([]);
    return respond.message(
      { content: `⚠️ ${(await ctx.lang().catch(() => Ctx.langFrom(null, null, null))).t("error_generic")}` },
      true,
    );
  }
}
