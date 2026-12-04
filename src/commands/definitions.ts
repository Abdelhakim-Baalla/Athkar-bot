import type {
  APIApplicationCommandIntegerOption,
  APIApplicationCommandStringOption,
  RESTPutAPIApplicationCommandsJSONBody,
} from "discord-api-types/v10";
import {
  ApplicationCommandOptionType as T,
  ApplicationIntegrationType,
  ChannelType,
  InteractionContextType,
} from "../discord/constants.ts";
import { METHODS } from "../content/prayer.ts";
import { PHRASES } from "./tasbih.ts";

/** Usable everywhere: in servers, in DMs, and as a user-installed app. */
const EVERYWHERE = {
  integration_types: [ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall],
  contexts: [InteractionContextType.Guild, InteractionContextType.BotDM, InteractionContextType.PrivateChannel],
};
/** Needs the bot in the server (shared state per server). */
const SERVER_ONLY = {
  integration_types: [ApplicationIntegrationType.GuildInstall],
  contexts: [InteractionContextType.Guild],
};

const fr = (s: string) => ({ fr: s });

const languageOpt = {
  type: T.String,
  name: "language",
  description: "Content language (77 available)",
  description_localizations: fr("Langue du contenu (77 disponibles)"),
  autocomplete: true,
} as const;
const cityOpt = {
  type: T.String,
  name: "city",
  description: "Your city (start typing)",
  description_localizations: fr("Votre ville (commencez à taper)"),
  autocomplete: true,
} as const;
const asrOpt: APIApplicationCommandStringOption = {
  type: T.String,
  name: "asr",
  description: "Asr calculation",
  description_localizations: fr("Calcul de Asr"),
  choices: [
    { name: "Standard (Shafi'i, Maliki, Hanbali)", value: "standard" },
    { name: "Hanafi", value: "hanafi" },
  ],
};
const methodOpt: APIApplicationCommandStringOption = {
  type: T.String,
  name: "method",
  description: "Prayer-time calculation method (default: by country)",
  description_localizations: fr("Méthode de calcul des horaires (par défaut : selon le pays)"),
  choices: [
    { name: "Automatic (by country)", value: "auto" },
    ...Object.entries(METHODS).map(([value, m]) => ({ name: m.label, value })),
  ],
};
const hijriOpt: APIApplicationCommandIntegerOption = {
  type: T.Integer,
  name: "hijri_offset",
  description: "Shift the Hijri date to match local moon sighting (-2…+2 days)",
  description_localizations: fr("Décaler la date hégirienne selon l'observation locale (-2…+2 jours)"),
  min_value: -2,
  max_value: 2,
};
const shareOpt = {
  type: T.Boolean,
  name: "share",
  description: "Post a card in the channel that anyone can start from",
  description_localizations: fr("Publier une carte que tout le monde peut ouvrir"),
} as const;

export const COMMANDS: RESTPutAPIApplicationCommandsJSONBody = [
  {
    name: "athkar",
    description: "Guided athkar with a counter — morning, evening, sleep, waking, after prayer",
    description_localizations: fr("Adhkar guidés avec compteur — matin, soir, coucher, réveil, après la prière"),
    options: [
      {
        type: T.String,
        name: "type",
        description: "Which athkar (default: depends on the time of day)",
        description_localizations: fr("Quels adhkar (par défaut : selon l'heure)"),
        choices: [
          { name: "☀️ Morning · أذكار الصباح", name_localizations: fr("☀️ Matin · أذكار الصباح"), value: "morning" },
          { name: "🌙 Evening · أذكار المساء", name_localizations: fr("🌙 Soir · أذكار المساء"), value: "evening" },
          {
            name: "🛏️ Before sleep · أذكار النوم",
            name_localizations: fr("🛏️ Avant de dormir · أذكار النوم"),
            value: "sleep",
          },
          {
            name: "🌅 Waking up · أذكار الاستيقاظ",
            name_localizations: fr("🌅 Réveil · أذكار الاستيقاظ"),
            value: "waking",
          },
          {
            name: "🕌 After prayer · أذكار بعد الصلاة",
            name_localizations: fr("🕌 Après la prière · أذكار بعد الصلاة"),
            value: "prayer",
          },
        ],
      },
      shareOpt,
    ],
    ...EVERYWHERE,
  },
  {
    name: "dua",
    description: "Find the authentic du'a for any situation (Hisn al-Muslim, 132 chapters)",
    description_localizations: fr("Trouver l'invocation authentique pour chaque situation (Hisn al-Muslim)"),
    options: [
      {
        type: T.String,
        name: "topic",
        description: "Travel, rain, distress, illness, entering the mosque…",
        description_localizations: fr("Voyage, pluie, angoisse, maladie, entrée à la mosquée…"),
        autocomplete: true,
        required: true,
      },
      shareOpt,
    ],
    ...EVERYWHERE,
  },
  {
    name: "verse",
    description: "A Quran verse with translation, tafsir and recitation (random if empty)",
    description_localizations: fr("Un verset avec traduction, tafsir et récitation (au hasard si vide)"),
    options: [
      {
        type: T.Integer,
        name: "surah",
        description: "Surah (name or number)",
        description_localizations: fr("Sourate (nom ou numéro)"),
        autocomplete: true,
        min_value: 1,
        max_value: 114,
      },
      {
        type: T.Integer,
        name: "ayah",
        description: "Ayah number",
        description_localizations: fr("Numéro du verset"),
        min_value: 1,
        max_value: 286,
      },
      languageOpt,
    ],
    ...EVERYWHERE,
  },
  {
    name: "hadith",
    description: "An authentic hadith with explanation and benefits (HadeethEnc)",
    description_localizations: fr("Un hadith authentique avec explication et enseignements (HadeethEnc)"),
    options: [
      {
        type: T.String,
        name: "topic",
        description: "Topic (default: any)",
        description_localizations: fr("Thème (par défaut : tous)"),
        autocomplete: true,
      },
      languageOpt,
    ],
    ...EVERYWHERE,
  },
  {
    name: "prayer",
    description: "Prayer times, Hijri date, next prayer and Qibla",
    description_localizations: fr("Horaires de prière, date hégirienne, prochaine prière et qibla"),
    options: [cityOpt],
    ...EVERYWHERE,
  },
  {
    name: "tasbih",
    description: "Start a collective tasbih the whole server counts together",
    description_localizations: fr("Lancer un tasbih collectif pour tout le serveur"),
    options: [
      {
        type: T.String,
        name: "phrase",
        description: "Which dhikr",
        description_localizations: fr("Quel dhikr"),
        choices: Object.entries(PHRASES).map(([value, p]) => ({ name: `${p.tr} · ${p.ar}`, value })),
      },
      {
        type: T.Integer,
        name: "goal",
        description: "Target count (default 100)",
        description_localizations: fr("Objectif (100 par défaut)"),
        min_value: 10,
        max_value: 100_000,
      },
    ],
    ...SERVER_ONLY,
  },
  {
    name: "khatma",
    description: "Complete the Quran together — one juz' each",
    description_localizations: fr("Terminer le Coran ensemble — un juz' chacun"),
    options: [
      {
        type: T.Subcommand,
        name: "start",
        description: "Start a new khatma",
        description_localizations: fr("Lancer une khatma"),
      },
      {
        type: T.Subcommand,
        name: "status",
        description: "Show the current khatma",
        description_localizations: fr("Afficher la khatma en cours"),
      },
      {
        type: T.Subcommand,
        name: "end",
        description: "End the current khatma",
        description_localizations: fr("Arrêter la khatma en cours"),
      },
    ],
    ...SERVER_ONLY,
  },
  {
    name: "setup",
    description: "Set up server reminders: channel, city, language",
    description_localizations: fr("Configurer les rappels du serveur : salon, ville, langue"),
    default_member_permissions: String(1 << 5), // Manage Server
    options: [
      {
        type: T.Channel,
        name: "channel",
        description: "Where reminders are posted",
        description_localizations: fr("Où publier les rappels"),
        channel_types: [ChannelType.GuildText, ChannelType.GuildAnnouncement],
      },
      cityOpt,
      languageOpt,
      {
        type: T.Role,
        name: "role",
        description: "Role to mention in reminders (optional)",
        description_localizations: fr("Rôle à mentionner dans les rappels (facultatif)"),
      },
      asrOpt,
      methodOpt,
      hijriOpt,
    ],
    ...SERVER_ONLY,
  },
  {
    name: "remind",
    description: "Personal reminders in your DMs (morning/evening athkar, daily verse…)",
    description_localizations: fr("Rappels personnels en message privé (adhkar, verset du jour…)"),
    ...EVERYWHERE,
  },
  {
    name: "settings",
    description: "Your language, city, Asr method and Hijri adjustment",
    description_localizations: fr("Votre langue, ville, méthode de Asr et ajustement hégirien"),
    options: [languageOpt, cityOpt, asrOpt, methodOpt, hijriOpt],
    ...EVERYWHERE,
  },
  {
    name: "me",
    description: "Your private streaks and stats",
    description_localizations: fr("Vos séries et statistiques privées"),
    ...EVERYWHERE,
  },
  { name: "help", description: "All commands", description_localizations: fr("Toutes les commandes"), ...EVERYWHERE },
  {
    name: "about",
    description: "Sources and credits",
    description_localizations: fr("Sources et remerciements"),
    ...EVERYWHERE,
  },
];
