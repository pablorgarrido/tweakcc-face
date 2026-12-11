// tweakcc-face: visual "faces" for Claude Code.
//
// A face is a look, not a behaviour: colours, the startup header, the spinner
// text and the input box. Choosing one touches three things:
//
//  1. The Claude Code binary, through the face patches (see ./apply.ts) — and
//     nothing else: no prompt, reminder or behaviour is touched.
//  2. A native Claude Code custom theme (`<claude config>/themes/<slug>.json`)
//     selected through the `theme` key of `<claude config>/settings.json`.
//     Colours live there, not in the binary, so the theme survives CC updates
//     and colours every theme-keyed surface (mods such as a usage band included).
//  3. `<tweakcc config>/face.json`, which records the face, the theme that was
//     active before it, and the colours a status-line script can read.
//
// "Original (repor)" undoes all three.

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { CONFIG_DIR } from './config';
import { FaceId } from './types';

/** The Copilot CLI colours, as approved in the mockup (03/12/2026). */
export const COPILOT_PALETTE = {
  background: '#0d1117',
  band: '#161b22',
  border: '#262c36',
  blue: '#4184f4',
  lightBlue: '#79b8ff',
  purple: '#8b32e8',
  lightPurple: '#a371f7',
  green: '#6fe0a0',
  yellow: '#e3b341',
  red: '#f85149',
  gray: '#9198a1',
  dimGray: '#6e7681',
  white: '#f0f6fc',
} as const;

const C = COPILOT_PALETTE;

export const COPILOT_THEME_SLUG = 'copilot-face';
export const COPILOT_THEME_SETTING = `custom:${COPILOT_THEME_SLUG}`;

/**
 * Overrides on top of CC's own dark theme. Every key must exist in CC's dark
 * theme (CC drops unknown keys and invalid colours when it loads the file).
 * The context-usage categories CC reports to mods are theme keys too:
 * System prompt = promptBorder, tools = inactive, MCP tools =
 * cyan_FOR_SUBAGENTS_ONLY, MCP instructions = green_FOR_SUBAGENTS_ONLY,
 * agents = permission, memory = claude, skills = warning,
 * messages = purple_FOR_SUBAGENTS_ONLY.
 */
export const COPILOT_THEME_OVERRIDES: Record<string, string> = {
  claude: C.blue,
  claudeShimmer: C.lightBlue,
  clawd_body: C.blue,
  text: C.white,
  inactive: C.gray,
  inactiveShimmer: '#b1bac4',
  subtle: C.dimGray,
  promptBorder: C.dimGray,
  promptBorderShimmer: C.gray,
  suggestion: C.blue,
  remember: C.blue,
  permission: C.lightPurple,
  permissionShimmer: '#c297ff',
  autoAccept: C.lightPurple,
  autoAcceptShimmer: '#c297ff',
  skill: C.lightPurple,
  merged: C.lightPurple,
  effortUltra: C.lightPurple,
  success: C.green,
  error: C.red,
  warning: C.yellow,
  warningShimmer: '#f2cc60',
  professionalBlue: C.blue,
  blue_FOR_SUBAGENTS_ONLY: C.blue,
  cyan_FOR_SUBAGENTS_ONLY: C.lightBlue,
  green_FOR_SUBAGENTS_ONLY: C.green,
  purple_FOR_SUBAGENTS_ONLY: C.purple,
  userMessageBackground: C.band,
  userMessageBackgroundHover: '#1f2630',
  composerSidebarBackground: C.band,
  bashMessageBackgroundColor: C.band,
  memoryBackgroundColor: C.band,
  rate_limit_fill: C.blue,
  rate_limit_empty: C.border,
  briefLabelYou: C.lightBlue,
  briefLabelClaude: C.blue,
};

/** The theme file CC reads from `<claude config>/themes/<slug>.json`. */
export const copilotThemeFile = () => ({
  name: 'Copilot (tweakcc-face)',
  base: 'dark',
  overrides: { ...COPILOT_THEME_OVERRIDES },
});

/** Colours handed to the welcome-box patch. */
export const COPILOT_WELCOME_PALETTE = {
  blue: C.blue,
  purple: C.purple,
  green: C.green,
  gray: C.gray,
  white: C.white,
  border: C.border,
};

/** Theme key the "bypass permissions on" indicator uses under this face. */
export const COPILOT_BYPASS_THEME_KEY = 'autoAccept';

/** The band behind the prompt input and the bar on its left. */
export const COPILOT_INPUT_BAND = {
  band: 'userMessageBackground',
  bar: C.lightPurple,
};

/** Colour of the "❯" in front of user messages and of the idle input chevron. */
export const COPILOT_POINTER_COLOR = C.blue;

/**
 * The spinner text, e.g. "_ Trabalhando…" with the "_" blinking. A local
 * override comes from TWEAKCC_FACE_SPINNER; it is read at apply time and
 * recorded in face.json.
 */
export const copilotSpinnerVerb = (): string =>
  process.env.TWEAKCC_FACE_SPINNER?.trim() || 'Trabalhando';

// CC advances the spinner one frame every 120 ms, so four frames on and four
// off blink the cursor at roughly once a second.
export const COPILOT_SPINNER_PHASES = ['_', '_', '_', '_', ' ', ' ', ' ', ' '];

/** Colours for a status-line script (model, path, branch, dim parts). */
export const COPILOT_STATUSLINE = {
  model: C.blue,
  path: C.white,
  branch: C.green,
  dim: C.dimGray,
};

export const FACE_CHOICES: { id: FaceId; label: string }[] = [
  { id: 'copilot', label: 'Copilot' },
  { id: 'original', label: 'Original (repor)' },
];

/** Accepts the face names a user is likely to type. */
export const parseFaceArg = (value: string): FaceId | null => {
  const v = value.trim().toLowerCase();
  if (v === 'copilot') return 'copilot';
  if (['original', 'repor', 'restore', 'reset'].includes(v)) return 'original';
  return null;
};

// =============================================================================
// Face state (`<tweakcc config>/face.json`)
// =============================================================================

export interface AntigravityFaceState {
  face: FaceId;
  previousColorScheme: string | null;
  previousStatusLine: unknown;
  previousTitle: unknown;
  updatedAt: string;
}

export interface FaceState {
  face: FaceId;
  /** CC's `theme` setting before the face set its own; null = it was unset. */
  previousTheme: string | null;
  /** Colours for a status-line script; absent for the original face. */
  statusline?: typeof COPILOT_STATUSLINE;
  /** The spinner text the face was applied with. */
  spinner?: string;
  /**
   * CC's `spinnerVerbs` setting before the face set its own; null = it was
   * unset. Absent in a face.json written before the face used the setting.
   */
  previousSpinnerVerbs?: unknown;
  /**
   * False when only the settings could be applied (a Bun AOT Claude Code,
   * 2.1.339+, has no JavaScript to patch): the binary was left as it was.
   */
  binaryPatched?: boolean;
  /** True while the mod that draws the welcome box is installed. */
  welcomeMod?: boolean;
  /** Antigravity CLI (`agy`) settings snapshot for apply/restore. */
  antigravity?: AntigravityFaceState;
  updatedAt: string;
}

export const FACE_STATE_FILE = () => path.join(CONFIG_DIR, 'face.json');

export const readFaceState = async (
  file = FACE_STATE_FILE()
): Promise<FaceState | null> => {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as FaceState;
  } catch {
    return null;
  }
};

export const writeFaceState = async (
  state: FaceState,
  file = FACE_STATE_FILE()
): Promise<void> => {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(state, null, 2) + '\n');
};

// =============================================================================
// Claude Code theme selection
// =============================================================================

/** CC's config directory: CLAUDE_CONFIG_DIR when set, else ~/.claude. */
export const getClaudeConfigDir = (): string =>
  process.env.CLAUDE_CONFIG_DIR?.trim() || path.join(os.homedir(), '.claude');

/**
 * Decides CC's `theme` setting for a face. Pure, so it can be tested.
 *
 * - copilot: remembers the theme in use (unless it is already ours) and
 *   selects the face's custom theme.
 * - original: puts back the remembered theme, or removes the key when there
 *   was none — but only while our theme is still the one selected, so a theme
 *   the user picked afterwards in /theme is left alone.
 */
export const nextThemeSetting = (
  face: FaceId,
  settings: Record<string, unknown>,
  state: FaceState | null
): { settings: Record<string, unknown>; previousTheme: string | null } => {
  const current =
    typeof settings.theme === 'string' ? (settings.theme as string) : null;
  const next = { ...settings };

  if (face === 'copilot') {
    const previousTheme =
      current === COPILOT_THEME_SETTING
        ? (state?.previousTheme ?? null)
        : current;
    next.theme = COPILOT_THEME_SETTING;
    return { settings: next, previousTheme };
  }

  if (current === COPILOT_THEME_SETTING) {
    const previous = state?.previousTheme ?? null;
    if (previous === null) delete next.theme;
    else next.theme = previous;
  }
  return { settings: next, previousTheme: null };
};

/** CC's `spinnerVerbs` setting that shows only the face's spinner text. */
export const spinnerVerbsSetting = (verb: string) => ({
  mode: 'replace',
  verbs: [verb],
});

export const sameJson = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Decides CC's `spinnerVerbs` setting for a face, the same way as
 * `nextThemeSetting`: copilot remembers the value in use (unless it is already
 * the face's own) and sets the face's text; original puts the remembered value
 * back only while the face's value is still the one set.
 */
export const nextSpinnerSetting = (
  face: FaceId,
  settings: Record<string, unknown>,
  state: FaceState | null,
  verb: string
): { settings: Record<string, unknown>; previousSpinnerVerbs: unknown } => {
  const current = settings.spinnerVerbs ?? null;
  const ours =
    state?.face === 'copilot' &&
    state.spinner &&
    'previousSpinnerVerbs' in state
      ? spinnerVerbsSetting(state.spinner)
      : null;
  const next = { ...settings };

  if (face === 'copilot') {
    const previousSpinnerVerbs =
      ours && sameJson(current, ours)
        ? (state!.previousSpinnerVerbs ?? null)
        : current;
    next.spinnerVerbs = spinnerVerbsSetting(verb);
    return { settings: next, previousSpinnerVerbs };
  }

  if (ours && sameJson(current, ours)) {
    const previous = state!.previousSpinnerVerbs ?? null;
    if (previous === null) delete next.spinnerVerbs;
    else next.spinnerVerbs = previous;
  }
  return { settings: next, previousSpinnerVerbs: null };
};

export const readJsonObject = async (
  file: string
): Promise<{ value: Record<string, unknown>; existed: boolean }> => {
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') {
      return { value: {}, existed: false };
    }
    throw e;
  }
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${file} does not hold a JSON object`);
  }
  return { value: parsed as Record<string, unknown>, existed: true };
};

export interface ThemeChange {
  settingsFile: string;
  themeFile: string;
  before: string | null;
  after: string | null;
  previousTheme: string | null;
  previousSpinnerVerbs: unknown;
  spinnerChanged: boolean;
  backupFile: string | null;
}

/**
 * Writes or removes the face's theme file and updates the `theme` and
 * `spinnerVerbs` keys of CC's settings.json. Other keys are kept as they are. A copy of settings.json is
 * left next to it (`settings.json.tweakcc-face.bak`) before it is rewritten.
 */
export const applyFaceTheme = async (
  face: FaceId,
  state: FaceState | null,
  claudeDir = getClaudeConfigDir(),
  spinnerVerb = copilotSpinnerVerb()
): Promise<ThemeChange> => {
  const settingsFile = path.join(claudeDir, 'settings.json');
  const themeFile = path.join(
    claudeDir,
    'themes',
    `${COPILOT_THEME_SLUG}.json`
  );

  const { value: settings, existed } = await readJsonObject(settingsFile);
  const { settings: themed, previousTheme } = nextThemeSetting(
    face,
    settings,
    state
  );
  const { settings: next, previousSpinnerVerbs } = nextSpinnerSetting(
    face,
    themed,
    state,
    spinnerVerb
  );
  const spinnerChanged = !sameJson(
    settings.spinnerVerbs ?? null,
    next.spinnerVerbs ?? null
  );

  if (face === 'copilot') {
    await fs.mkdir(path.dirname(themeFile), { recursive: true });
    await fs.writeFile(
      themeFile,
      JSON.stringify(copilotThemeFile(), null, 2) + '\n'
    );
  }

  const before = typeof settings.theme === 'string' ? settings.theme : null;
  const after = typeof next.theme === 'string' ? next.theme : null;
  let backupFile: string | null = null;
  if (before !== after || spinnerChanged) {
    if (existed) {
      backupFile = `${settingsFile}.tweakcc-face.bak`;
      await fs.copyFile(settingsFile, backupFile);
    }
    await fs.mkdir(claudeDir, { recursive: true });
    await fs.writeFile(settingsFile, JSON.stringify(next, null, 2) + '\n');
  }

  if (face === 'original' && after !== COPILOT_THEME_SETTING) {
    await fs.rm(themeFile, { force: true });
  }

  return {
    settingsFile,
    themeFile,
    before,
    after,
    previousTheme,
    previousSpinnerVerbs,
    spinnerChanged,
    backupFile,
  };
};
