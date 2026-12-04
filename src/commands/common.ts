import type { APIInteractionResponse } from "discord-api-types/v10";
import type { Ctx } from "../interactions/context.ts";
import { respond } from "../discord/ui.ts";
import { isSupportedLang, searchLanguages } from "../i18n/languages.ts";

export async function languageAutocomplete(ctx: Ctx): Promise<APIInteractionResponse> {
  return respond.choices(
    searchLanguages(ctx.focused.value).map((l) => ({ name: `${l.native} (${l.code})`, value: l.code })),
  );
}

/** A `language:` option value if it is a supported content language. */
export const languageOption = (ctx: Ctx): string | null => {
  const v = ctx.options.language;
  return typeof v === "string" && isSupportedLang(v) ? v : null;
};
