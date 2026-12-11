import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  AGY_COLOR_SCHEME,
  AGY_STATUSLINE_FILENAME,
  AGY_TITLE_FILENAME,
  antigravityStatuslineCommand,
  antigravityTitleCommand,
  applyAntigravityFace,
  formatNodeCommand,
  nextAntigravitySettings,
  parseTargetArg,
} from './antigravity';
import { AntigravityFaceState, FaceState } from './faces';

describe('parseTargetArg', () => {
  it('accepts claude, antigravity, and all aliases', () => {
    expect(parseTargetArg('claude')).toBe('claude');
    expect(parseTargetArg('Claude-Code')).toBe('claude');
    expect(parseTargetArg('cc')).toBe('claude');
    expect(parseTargetArg('antigravity')).toBe('antigravity');
    expect(parseTargetArg('AGY')).toBe('antigravity');
    expect(parseTargetArg('all')).toBe('all');
    expect(parseTargetArg('both')).toBe('all');
    expect(parseTargetArg('ambos')).toBe('all');
    expect(parseTargetArg('todos')).toBe('all');
    expect(parseTargetArg('vscode')).toBeNull();
    expect(parseTargetArg('')).toBeNull();
  });
});

describe('nextAntigravitySettings', () => {
  const agyDir = path.join(os.tmpdir(), 'agy-test');

  const agyState = (
    previousColorScheme: string | null,
    previousStatusLine: unknown = null,
    previousTitle: unknown = null
  ): AntigravityFaceState => ({
    face: 'copilot',
    previousColorScheme,
    previousStatusLine,
    previousTitle,
    updatedAt: '2026-12-11T00:00:00.000Z',
  });

  it('copilot sets colorScheme, statusLine, and title while remembering prior values', () => {
    const customStatus = { type: 'command', command: 'echo hi' };
    const r = nextAntigravitySettings(
      'copilot',
      { colorScheme: 'dark', statusLine: customStatus, toolPermission: 'auto' },
      null,
      agyDir
    );

    expect(r.settings).toEqual({
      toolPermission: 'auto',
      colorScheme: AGY_COLOR_SCHEME,
      statusLine: antigravityStatuslineCommand(agyDir),
      title: antigravityTitleCommand(agyDir),
    });
    expect(r.previousColorScheme).toBe('dark');
    expect(r.previousStatusLine).toEqual(customStatus);
    expect(r.previousTitle).toBeNull();
  });

  it('copilot twice preserves the first remembered values', () => {
    const firstStatus = { type: 'command', command: 'echo orig' };
    const r = nextAntigravitySettings(
      'copilot',
      {
        colorScheme: AGY_COLOR_SCHEME,
        statusLine: antigravityStatuslineCommand(agyDir),
        title: antigravityTitleCommand(agyDir),
      },
      agyState('tokyo night', firstStatus, null),
      agyDir
    );

    expect(r.previousColorScheme).toBe('tokyo night');
    expect(r.previousStatusLine).toEqual(firstStatus);
    expect(r.previousTitle).toBeNull();
  });

  it('original restores remembered values and removes previously unset keys', () => {
    const origStatus = { type: 'command', command: 'echo orig' };
    const r = nextAntigravitySettings(
      'original',
      {
        colorScheme: AGY_COLOR_SCHEME,
        statusLine: antigravityStatuslineCommand(agyDir),
        title: antigravityTitleCommand(agyDir),
        model: 'Orchestrator (Neon)',
      },
      agyState('dark', origStatus, null),
      agyDir
    );

    expect(r.settings).toEqual({
      colorScheme: 'dark',
      statusLine: origStatus,
      model: 'Orchestrator (Neon)',
    });
    expect(r.settings).not.toHaveProperty('title');
  });

  it('original leaves values the user modified since apply', () => {
    const userStatus = { type: 'command', command: 'echo mine' };
    const r = nextAntigravitySettings(
      'original',
      {
        colorScheme: 'solarized dark',
        statusLine: userStatus,
        title: antigravityTitleCommand(agyDir),
      },
      agyState('dark', null, null),
      agyDir
    );

    expect(r.settings).toEqual({
      colorScheme: 'solarized dark',
      statusLine: userStatus,
    });
  });

  it('omits quotes for paths without spaces and quotes paths with spaces', () => {
    const noSpaceDir = path.join(
      'C:',
      'Users',
      'jane.doe',
      '.gemini',
      'antigravity-cli'
    );
    expect(antigravityStatuslineCommand(noSpaceDir).command).toBe(
      `node ${path.join(noSpaceDir, AGY_STATUSLINE_FILENAME)}`
    );
    expect(antigravityTitleCommand(noSpaceDir).command).toBe(
      `node ${path.join(noSpaceDir, AGY_TITLE_FILENAME)}`
    );
    expect(formatNodeCommand('C:\\Users\\Jane Doe\\script.mjs')).toBe(
      'node "C:\\Users\\Jane Doe\\script.mjs"'
    );
  });

  it('recognizes legacy v0.1.6 quoted commands on re-apply and revert', () => {
    const origStatus = { type: 'command', command: 'echo orig' };
    const legacyStatus = {
      type: 'command',
      command: `node "${path.join(agyDir, AGY_STATUSLINE_FILENAME)}"`,
      enabled: true,
    };
    const legacyTitle = {
      type: 'command',
      command: `node "${path.join(agyDir, AGY_TITLE_FILENAME)}"`,
      enabled: true,
    };

    const reapplied = nextAntigravitySettings(
      'copilot',
      {
        colorScheme: AGY_COLOR_SCHEME,
        statusLine: legacyStatus,
        title: legacyTitle,
      },
      agyState('dark', origStatus, null),
      agyDir
    );
    expect(reapplied.previousStatusLine).toEqual(origStatus);
    expect(reapplied.previousTitle).toBeNull();
    expect(reapplied.settings.statusLine).toEqual(
      antigravityStatuslineCommand(agyDir)
    );
    expect(reapplied.settings.title).toEqual(antigravityTitleCommand(agyDir));

    const reverted = nextAntigravitySettings(
      'original',
      {
        colorScheme: AGY_COLOR_SCHEME,
        statusLine: legacyStatus,
        title: legacyTitle,
      },
      agyState('dark', origStatus, null),
      agyDir
    );
    expect(reverted.settings).toEqual({
      colorScheme: 'dark',
      statusLine: origStatus,
    });
  });
});

describe('applyAntigravityFace', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tweakcc-agy-'));
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  const readJson = async (name: string) =>
    JSON.parse(await fs.readFile(path.join(dir, name), 'utf8'));

  it('round-trips copilot -> original, writing and cleaning up scripts and backup', async () => {
    const original = {
      colorScheme: 'dark',
      statusLine: { type: 'command', command: '', enabled: true },
      toolPermission: 'always-proceed',
    };
    await fs.writeFile(
      path.join(dir, 'settings.json'),
      JSON.stringify(original, null, 2)
    );

    const on = await applyAntigravityFace('copilot', null, dir, 'Trabalhando');
    expect(on.colorSchemeBefore).toBe('dark');
    expect(on.colorSchemeAfter).toBe(AGY_COLOR_SCHEME);
    expect(on.statusLineChanged).toBe(true);
    expect(on.titleChanged).toBe(true);
    expect(on.backupFile).toBe(
      path.join(dir, 'settings.json.tweakcc-face.bak')
    );

    expect(await readJson('settings.json.tweakcc-face.bak')).toEqual(original);
    expect(await readJson('settings.json')).toEqual({
      toolPermission: 'always-proceed',
      colorScheme: AGY_COLOR_SCHEME,
      statusLine: antigravityStatuslineCommand(dir),
      title: antigravityTitleCommand(dir),
    });

    await expect(
      fs.stat(path.join(dir, AGY_STATUSLINE_FILENAME))
    ).resolves.toBeDefined();
    await expect(
      fs.stat(path.join(dir, AGY_TITLE_FILENAME))
    ).resolves.toBeDefined();

    const state: FaceState = {
      face: 'copilot',
      previousTheme: null,
      antigravity: on.nextState,
      updatedAt: '',
    };
    const off = await applyAntigravityFace('original', state, dir);
    expect(off.colorSchemeAfter).toBe('dark');
    expect(await readJson('settings.json')).toEqual(original);

    await expect(
      fs.stat(path.join(dir, AGY_STATUSLINE_FILENAME))
    ).rejects.toThrow();
    await expect(fs.stat(path.join(dir, AGY_TITLE_FILENAME))).rejects.toThrow();
  });

  it('creates settings.json when missing and restores to empty object', async () => {
    const on = await applyAntigravityFace('copilot', null, dir, 'Trabalhando');
    expect(await readJson('settings.json')).toEqual({
      colorScheme: AGY_COLOR_SCHEME,
      statusLine: antigravityStatuslineCommand(dir),
      title: antigravityTitleCommand(dir),
    });

    const state: FaceState = {
      face: 'copilot',
      previousTheme: null,
      antigravity: on.nextState,
      updatedAt: '',
    };
    await applyAntigravityFace('original', state, dir);
    expect(await readJson('settings.json')).toEqual({});
  });

  it('refuses to rewrite invalid JSON settings.json', async () => {
    await fs.writeFile(path.join(dir, 'settings.json'), '{ broken json');
    await expect(applyAntigravityFace('copilot', null, dir)).rejects.toThrow();
    expect(await fs.readFile(path.join(dir, 'settings.json'), 'utf8')).toBe(
      '{ broken json'
    );
  });

  it('generated statusline script formats 2-line Copilot ANSI output cleanly', async () => {
    await applyAntigravityFace('copilot', null, dir, 'Trabalhando');
    const scriptPath = path.join(dir, AGY_STATUSLINE_FILENAME);

    const payloadFull = {
      cwd: dir,
      terminal_width: 100,
      model: {
        id: 'Gemini 4 Argon (Medium)',
        display_name: 'Gemini 4 Argon (Medium)',
        effort: 'medium',
      },
      context_window: { context_window_size: 1_000_000, used_percentage: 0 },
      quota: {
        'gemini-5h': { remaining_fraction: 0.61, reset_in_seconds: 7200 },
        'gemini-weekly': { remaining_fraction: 0.9, reset_in_seconds: 594000 },
        '3p-5h': { remaining_fraction: 1, reset_in_seconds: 0 },
        '3p-weekly': { remaining_fraction: 1, reset_in_seconds: 0 },
      },
    };
    const res1 = spawnSync(process.execPath, [scriptPath], {
      input: JSON.stringify(payloadFull),
      encoding: 'utf8',
    });
    expect(res1.status).toBe(0);
    const lines1 = res1.stdout.split('\n');
    expect(lines1).toHaveLength(2);
    expect(lines1[0]).toContain('ctx');
    expect(lines1[0]).toContain('░'.repeat(30));
    expect(lines1[0]).toContain('0%');
    expect(lines1[0]).toContain('0/1M');
    expect(lines1[0]).toContain('5h');
    expect(lines1[0]).toContain('61%');
    expect(lines1[0]).toContain('livre · 2h00m');
    expect(lines1[0]).toContain('7d');
    expect(lines1[0]).toContain('90%');
    expect(lines1[0]).toContain('│');
    expect(lines1[0]).toContain('5h_3P');
    expect(lines1[0]).toContain('7d_3P');
    expect(lines1[0]).toContain('livre · --');

    // Line 2: Copilot blue RGB escape for model, no duplicate (medium), cwd
    expect(lines1[1]).toContain('\x1b[1;38;2;65;132;244m');
    expect(lines1[1]).toContain('Gemini 4 Argon (Medium)');
    expect(lines1[1]).not.toContain('(Medium) \x1b[38;2;110;118;129m(medium)');
    expect(lines1[1]).toContain(`"${dir}"`);

    const payloadCompactWarn = {
      cwd: dir,
      terminal_width: 100,
      model: { id: 'sonnet', display_name: 'Sonnet', effort: 'high' },
      context_window: { context_window_size: 1_000_000, used_percentage: 42 },
    };
    const res2 = spawnSync(process.execPath, [scriptPath], {
      input: JSON.stringify(payloadCompactWarn),
      encoding: 'utf8',
    });
    expect(res2.status).toBe(0);
    const lines2 = res2.stdout.split('\n');
    expect(lines2[0]).toContain('█');
    expect(lines2[0]).toContain('42%');
    expect(lines2[0]).toContain('420k/1M');
    expect(lines2[0]).toContain('⚠ /compact');
    expect(lines2[1]).toContain('Sonnet');
    expect(lines2[1]).toContain('(high)');

    const resInvalid = spawnSync(process.execPath, [scriptPath], {
      input: 'not-json',
      encoding: 'utf8',
    });
    expect(resInvalid.status).toBe(0);
    expect(resInvalid.stdout).toBe('');
  });

  it('generated title script outputs plain-text titles per agent_state without ANSI codes', async () => {
    await applyAntigravityFace('copilot', null, dir, 'Trabalhando');
    const scriptPath = path.join(dir, AGY_TITLE_FILENAME);
    const folder = path.basename(dir);

    const runTitle = (payload: Record<string, unknown>) => {
      const res = spawnSync(process.execPath, [scriptPath], {
        input: JSON.stringify(payload),
        encoding: 'utf8',
      });
      expect(res.status).toBe(0);
      expect(res.stdout).not.toContain('\x1b');
      return res.stdout;
    };

    expect(runTitle({ cwd: dir, agent_state: 'working' })).toBe(
      `_ Trabalhando… · ${folder}`
    );
    expect(runTitle({ cwd: dir, agent_state: 'tool_use' })).toBe(
      `_ Trabalhando… · ${folder}`
    );
    expect(runTitle({ cwd: dir, agent_state: 'reviewing' })).toBe(
      `? Aguardando · ${folder}`
    );
    expect(runTitle({ cwd: dir, agent_state: 'error' })).toBe(
      `! Erro · ${folder}`
    );
    expect(
      runTitle({
        cwd: dir,
        agent_state: 'idle',
        model: { display_name: 'Gemini 4' },
      })
    ).toBe(`❯ ${folder} — Gemini 4`);
  });
});
