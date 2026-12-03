import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  applyFaceTheme,
  COPILOT_SPINNER_VERB,
  COPILOT_THEME_OVERRIDES,
  COPILOT_THEME_SETTING,
  copilotThemeFile,
  FACE_PATCH_IDS,
  FaceState,
  nextThemeSetting,
  parseFaceArg,
  withFace,
} from './faces';
import { DEFAULT_SETTINGS } from './defaultSettings';
import { getAllPatchDefinitions } from './patches/index';

// The keys of CC 2.1.335's dark theme. CC drops any override whose key is not
// in its base theme, so a typo here would silently lose a colour.
const CC_2_1_335_DARK_KEYS = [
  'autoAccept',
  'autoAcceptShimmer',
  'skill',
  'bashBorder',
  'claude',
  'claudeShimmer',
  'claudeBlue_FOR_SYSTEM_SPINNER',
  'claudeBlueShimmer_FOR_SYSTEM_SPINNER',
  'permission',
  'permissionShimmer',
  'planMode',
  'ide',
  'promptBorder',
  'promptBorderShimmer',
  'text',
  'inverseText',
  'inactive',
  'inactiveShimmer',
  'subtle',
  'suggestion',
  'remember',
  'background',
  'success',
  'error',
  'warning',
  'merged',
  'warningShimmer',
  'diffAdded',
  'diffRemoved',
  'diffAddedDimmed',
  'diffRemovedDimmed',
  'diffAddedWord',
  'diffRemovedWord',
  'red_FOR_SUBAGENTS_ONLY',
  'blue_FOR_SUBAGENTS_ONLY',
  'green_FOR_SUBAGENTS_ONLY',
  'yellow_FOR_SUBAGENTS_ONLY',
  'purple_FOR_SUBAGENTS_ONLY',
  'orange_FOR_SUBAGENTS_ONLY',
  'pink_FOR_SUBAGENTS_ONLY',
  'cyan_FOR_SUBAGENTS_ONLY',
  'professionalBlue',
  'chromeYellow',
  'clawd_body',
  'clawd_background',
  'userMessageBackground',
  'userMessageBackgroundHover',
  'composerSidebarBackground',
  'selectionBg',
  'bashMessageBackgroundColor',
  'memoryBackgroundColor',
  'rate_limit_fill',
  'rate_limit_empty',
  'fastMode',
  'fastModeShimmer',
  'effortUltra',
  'briefLabelYou',
  'briefLabelClaude',
];

describe('Copilot theme', () => {
  it('only overrides keys CC knows', () => {
    for (const key of Object.keys(COPILOT_THEME_OVERRIDES)) {
      expect(CC_2_1_335_DARK_KEYS).toContain(key);
    }
  });

  it('uses colours CC accepts (#rrggbb)', () => {
    for (const value of Object.values(COPILOT_THEME_OVERRIDES)) {
      expect(value).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('is a dark-based theme with the approved accents', () => {
    const file = copilotThemeFile();
    expect(file.base).toBe('dark');
    expect(file.overrides.claude).toBe('#4184f4');
    expect(file.overrides.userMessageBackground).toBe('#161b22');
    expect(file.overrides.autoAccept).toBe('#a371f7');
    expect(file.overrides.success).toBe('#6fe0a0');
  });
});

describe('face patches', () => {
  it('are all registered patch ids', () => {
    const ids = getAllPatchDefinitions().map(d => d.id as string);
    for (const id of FACE_PATCH_IDS) expect(ids).toContain(id);
  });

  it('include nothing model-facing', () => {
    const defs = getAllPatchDefinitions().filter(d =>
      (FACE_PATCH_IDS as readonly string[]).includes(d.id)
    );
    expect(defs.filter(d => d.modelFacing)).toEqual([]);
  });
});

describe('parseFaceArg', () => {
  it('accepts the face names', () => {
    expect(parseFaceArg('Copilot')).toBe('copilot');
    expect(parseFaceArg('original')).toBe('original');
    expect(parseFaceArg('repor')).toBe('original');
    expect(parseFaceArg('restore')).toBe('original');
    expect(parseFaceArg('vscode')).toBeNull();
  });
});

describe('withFace', () => {
  it('sets the spinner, input box and face for copilot', () => {
    const s = withFace(DEFAULT_SETTINGS, 'copilot');
    expect(s.face).toEqual({ id: 'copilot' });
    expect(s.thinkingVerbs.verbs).toEqual([COPILOT_SPINNER_VERB]);
    expect(s.thinkingVerbs.keepPastTense).toBe(true);
    expect(s.thinkingVerbs.format).toBe(DEFAULT_SETTINGS.thinkingVerbs.format);
    expect(s.thinkingStyle.phases.join('')).toBe('____    ');
    expect(s.thinkingStyle.reverseMirror).toBe(false);
    expect(s.inputBox.removeBorder).toBe(true);
    expect(s.inputBox.chevronIdleThemeColor).toBe('#4184f4');
  });

  it('does not touch the input object it was given', () => {
    const before = JSON.stringify(DEFAULT_SETTINGS);
    withFace(DEFAULT_SETTINGS, 'copilot');
    expect(JSON.stringify(DEFAULT_SETTINGS)).toBe(before);
  });

  it('leaves everything but the face id for original', () => {
    const s = withFace(DEFAULT_SETTINGS, 'original');
    expect(s.face).toEqual({ id: 'original' });
    expect(s.thinkingVerbs).toEqual(DEFAULT_SETTINGS.thinkingVerbs);
    expect(s.inputBox).toEqual(DEFAULT_SETTINGS.inputBox);
  });
});

const state = (previousTheme: string | null): FaceState => ({
  face: 'copilot',
  previousTheme,
  updatedAt: '2026-12-03T00:00:00.000Z',
});

describe('nextThemeSetting', () => {
  it('copilot remembers an unset theme as null', () => {
    const r = nextThemeSetting('copilot', { model: 'sonnet' }, null);
    expect(r.settings).toEqual({
      model: 'sonnet',
      theme: COPILOT_THEME_SETTING,
    });
    expect(r.previousTheme).toBeNull();
  });

  it('copilot remembers the theme in use', () => {
    const r = nextThemeSetting('copilot', { theme: 'light' }, null);
    expect(r.previousTheme).toBe('light');
  });

  it('copilot twice keeps the first remembered theme', () => {
    const r = nextThemeSetting(
      'copilot',
      { theme: COPILOT_THEME_SETTING },
      state('dark-ansi')
    );
    expect(r.previousTheme).toBe('dark-ansi');
  });

  it('original removes the key when there was no theme before', () => {
    const r = nextThemeSetting(
      'original',
      { model: 'sonnet', theme: COPILOT_THEME_SETTING },
      state(null)
    );
    expect(r.settings).toEqual({ model: 'sonnet' });
  });

  it('original puts the remembered theme back', () => {
    const r = nextThemeSetting(
      'original',
      { theme: COPILOT_THEME_SETTING },
      state('light')
    );
    expect(r.settings).toEqual({ theme: 'light' });
  });

  it('original leaves a theme the user picked since', () => {
    const r = nextThemeSetting('original', { theme: 'light' }, state('dark'));
    expect(r.settings).toEqual({ theme: 'light' });
  });
});

describe('applyFaceTheme', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tweakcc-face-'));
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  const read = async (f: string) =>
    JSON.parse(await fs.readFile(path.join(dir, f), 'utf8'));

  it('round-trips: copilot then original leaves settings as they were', async () => {
    const original = { model: 'sonnet', statusLine: { type: 'command' } };
    await fs.writeFile(
      path.join(dir, 'settings.json'),
      JSON.stringify(original, null, 2)
    );

    const on = await applyFaceTheme('copilot', null, dir);
    expect(on.before).toBeNull();
    expect(on.after).toBe(COPILOT_THEME_SETTING);
    expect(await read('settings.json')).toEqual({
      ...original,
      theme: COPILOT_THEME_SETTING,
    });
    expect(await read('themes/copilot-face.json')).toEqual(copilotThemeFile());
    expect(await read('settings.json.tweakcc-face.bak')).toEqual(original);

    const off = await applyFaceTheme(
      'original',
      { face: 'copilot', previousTheme: on.previousTheme, updatedAt: '' },
      dir
    );
    expect(off.after).toBeNull();
    expect(await read('settings.json')).toEqual(original);
    await expect(
      fs.stat(path.join(dir, 'themes/copilot-face.json'))
    ).rejects.toThrow();
  });

  it('creates settings.json when there is none', async () => {
    await applyFaceTheme('copilot', null, dir);
    expect(await read('settings.json')).toEqual({
      theme: COPILOT_THEME_SETTING,
    });
  });

  it('refuses to rewrite a settings.json it cannot parse', async () => {
    await fs.writeFile(path.join(dir, 'settings.json'), '{ not json');
    await expect(applyFaceTheme('copilot', null, dir)).rejects.toThrow();
    expect(await fs.readFile(path.join(dir, 'settings.json'), 'utf8')).toBe(
      '{ not json'
    );
  });
});
