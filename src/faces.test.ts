import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  applyFaceTheme,
  COPILOT_SPINNER_PHASES,
  COPILOT_THEME_OVERRIDES,
  COPILOT_THEME_SETTING,
  copilotThemeFile,
  FaceState,
  nextSpinnerSetting,
  nextThemeSetting,
  parseFaceArg,
  spinnerVerbsSetting,
} from './faces';
import { copilotPatches } from './apply';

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
  it('are the ten visual patches, in order', () => {
    expect(copilotPatches().map(p => p.id)).toEqual([
      'thinking-verbs',
      'thinker-symbol-chars',
      'thinker-symbol-width',
      'thinker-symbol-mirror',
      'input-box-border',
      'input-chevron-color',
      'face-input-band',
      'face-welcome',
      'face-bypass-color',
      'face-user-pointer-color',
    ]);
  });

  it('blink the spinner cursor at about 1 Hz', () => {
    expect(COPILOT_SPINNER_PHASES.join('')).toBe('____    ');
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

describe('nextSpinnerSetting', () => {
  const applied = (previous: unknown): FaceState => ({
    face: 'copilot',
    previousTheme: null,
    spinner: 'Trabalhando',
    previousSpinnerVerbs: previous,
    updatedAt: '',
  });
  const mine = { mode: 'append', verbs: ['Pensando'] };

  it('copilot sets the face text and remembers an unset value as null', () => {
    const r = nextSpinnerSetting(
      'copilot',
      { model: 'x' },
      null,
      'Trabalhando'
    );
    expect(r.settings).toEqual({
      model: 'x',
      spinnerVerbs: { mode: 'replace', verbs: ['Trabalhando'] },
    });
    expect(r.previousSpinnerVerbs).toBeNull();
  });

  it('copilot twice keeps the first remembered value', () => {
    const r = nextSpinnerSetting(
      'copilot',
      { spinnerVerbs: spinnerVerbsSetting('Trabalhando') },
      applied(mine),
      'Outra frase'
    );
    expect(r.previousSpinnerVerbs).toEqual(mine);
    expect(r.settings.spinnerVerbs).toEqual(spinnerVerbsSetting('Outra frase'));
  });

  it('original puts the remembered value back, or removes the key', () => {
    const on = { spinnerVerbs: spinnerVerbsSetting('Trabalhando') };
    expect(
      nextSpinnerSetting('original', on, applied(mine), 'x').settings
    ).toEqual({ spinnerVerbs: mine });
    expect(
      nextSpinnerSetting('original', on, applied(null), 'x').settings
    ).toEqual({});
  });

  it('original leaves a value the user set since', () => {
    const r = nextSpinnerSetting(
      'original',
      { spinnerVerbs: mine },
      applied(null),
      'x'
    );
    expect(r.settings).toEqual({ spinnerVerbs: mine });
  });

  it('original leaves the key alone for a face.json from before the setting', () => {
    const old: FaceState = {
      face: 'copilot',
      previousTheme: null,
      spinner: 'Trabalhando',
      updatedAt: '',
    };
    const on = { spinnerVerbs: spinnerVerbsSetting('Trabalhando') };
    expect(nextSpinnerSetting('original', on, old, 'x').settings).toEqual(on);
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

    const on = await applyFaceTheme('copilot', null, dir, 'Trabalhando');
    expect(on.before).toBeNull();
    expect(on.after).toBe(COPILOT_THEME_SETTING);
    expect(on.spinnerChanged).toBe(true);
    expect(await read('settings.json')).toEqual({
      ...original,
      theme: COPILOT_THEME_SETTING,
      spinnerVerbs: spinnerVerbsSetting('Trabalhando'),
    });
    expect(await read('themes/copilot-face.json')).toEqual(copilotThemeFile());
    expect(await read('settings.json.tweakcc-face.bak')).toEqual(original);

    const off = await applyFaceTheme(
      'original',
      {
        face: 'copilot',
        previousTheme: on.previousTheme,
        spinner: 'Trabalhando',
        previousSpinnerVerbs: on.previousSpinnerVerbs,
        updatedAt: '',
      },
      dir
    );
    expect(off.after).toBeNull();
    expect(await read('settings.json')).toEqual(original);
    await expect(
      fs.stat(path.join(dir, 'themes/copilot-face.json'))
    ).rejects.toThrow();
  });

  it('creates settings.json when there is none', async () => {
    await applyFaceTheme('copilot', null, dir, 'Trabalhando');
    expect(await read('settings.json')).toEqual({
      theme: COPILOT_THEME_SETTING,
      spinnerVerbs: spinnerVerbsSetting('Trabalhando'),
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
