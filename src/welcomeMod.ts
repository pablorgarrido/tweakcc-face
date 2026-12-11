// The welcome logo on a compiled Claude Code (Bun AOT, 2.1.339+).
//
// Such a build carries no JavaScript, so the face-welcome patch cannot reach
// the logo. Claude Code's own mod API can: the logo is the `Welcome` render
// site, and a `ui.render` hook that answers an empty Box hides it. The mod
// lives in a local marketplace under the tweakcc config folder and is
// installed with Claude Code's own `plugin` commands, so it survives Claude
// Code updates and is undone with `--face original`.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

import { CONFIG_DIR } from './config';
import { getClaudeConfigDir } from './faces';
import { debug } from './utils';

export const WELCOME_MOD_MARKETPLACE = 'tweakcc-face';
export const WELCOME_MOD_NAME = 'hide-welcome';
export const WELCOME_MOD_ID = `${WELCOME_MOD_NAME}@${WELCOME_MOD_MARKETPLACE}`;

export const WELCOME_MOD_DIR = () => path.join(CONFIG_DIR, 'mod');

const REGISTER_TSX = `import type { Register } from 'claude-code';

// The welcome logo is the \`Welcome\` render site: an empty Box hides it.
// Where the logo is gone, Claude Code still draws its one dim line for an
// expired trial or the Remote Control status.
export const register: Register = on => {
  on('ui.render', { component: 'Welcome' }, ($, e) => {
    const { Box } = $.ui.resolve(e);
    return <Box />;
  });
};
`;

/** The marketplace folder's files, path relative to it -> contents. */
export const welcomeModFiles = (): Record<string, string> => ({
  '.claude-plugin/marketplace.json':
    JSON.stringify(
      {
        name: WELCOME_MOD_MARKETPLACE,
        owner: { name: 'tweakcc-face' },
        plugins: [{ name: WELCOME_MOD_NAME, source: `./${WELCOME_MOD_NAME}` }],
      },
      null,
      2
    ) + '\n',
  [`${WELCOME_MOD_NAME}/.claude-plugin/plugin.json`]:
    JSON.stringify(
      {
        name: WELCOME_MOD_NAME,
        version: '0.1.0',
        description:
          'Hides the Claude Code welcome box (tweakcc-face, compiled builds).',
        license: 'MIT',
      },
      null,
      2
    ) + '\n',
  [`${WELCOME_MOD_NAME}/hooks/hooks.json`]:
    JSON.stringify({ modules: ['./register.tsx'] }) + '\n',
  [`${WELCOME_MOD_NAME}/hooks/register.tsx`]: REGISTER_TSX,
});

const runClaude = (
  claudeExe: string,
  args: string[]
): { ok: boolean; output: string } => {
  const r = spawnSync(claudeExe, args, {
    encoding: 'utf8',
    timeout: 120000,
    windowsHide: true,
  });
  const output = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
  debug(`claude ${args.join(' ')} -> ${r.status}: ${output}`);
  return { ok: !r.error && r.status === 0, output };
};

/**
 * Writes the mod and installs it for the user. Throws with Claude Code's own
 * message when it refuses.
 */
export const installWelcomeMod = async (claudeExe: string): Promise<void> => {
  const dir = WELCOME_MOD_DIR();
  for (const [rel, text] of Object.entries(welcomeModFiles())) {
    const file = path.join(dir, rel);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, text);
  }

  // Added again on every apply: a no-op when it is known, and it re-reads
  // the folder when it is.
  const added = runClaude(claudeExe, [
    'plugin',
    'marketplace',
    'add',
    dir,
    '--scope',
    'user',
  ]);
  if (!added.ok && !/already/i.test(added.output)) {
    throw new Error(`could not add the mod's marketplace: ${added.output}`);
  }
  const installed = runClaude(claudeExe, [
    'plugin',
    'install',
    WELCOME_MOD_ID,
    '--scope',
    'user',
  ]);
  if (!installed.ok && !/already/i.test(installed.output)) {
    throw new Error(`could not install the mod: ${installed.output}`);
  }
};

/**
 * Claude Code leaves `enabledPlugins: {}` and `extraKnownMarketplaces: {}`
 * behind after the uninstall; drop them so settings.json reads as before.
 */
const dropEmptyPluginKeys = async (settingsFile: string): Promise<void> => {
  let settings: Record<string, unknown>;
  try {
    settings = JSON.parse(await fs.readFile(settingsFile, 'utf8')) as Record<
      string,
      unknown
    >;
  } catch {
    return;
  }
  let changed = false;
  for (const key of ['enabledPlugins', 'extraKnownMarketplaces']) {
    const v = settings[key];
    if (v && typeof v === 'object' && Object.keys(v).length === 0) {
      delete settings[key];
      changed = true;
    }
  }
  if (changed) {
    await fs.writeFile(settingsFile, JSON.stringify(settings, null, 2) + '\n');
  }
};

/**
 * Uninstalls the mod and removes its marketplace and folder. Best effort:
 * returns what Claude Code said when a step did not go through.
 */
export const removeWelcomeMod = async (
  claudeExe: string
): Promise<string[]> => {
  const problems: string[] = [];
  const dir = WELCOME_MOD_DIR();
  const known = await fs
    .stat(dir)
    .then(() => true)
    .catch(() => false);
  if (!known) return problems;

  const steps: string[][] = [
    ['plugin', 'uninstall', WELCOME_MOD_ID, '--scope', 'user'],
    ['plugin', 'marketplace', 'remove', WELCOME_MOD_MARKETPLACE],
  ];
  for (const args of steps) {
    const r = runClaude(claudeExe, args);
    if (
      !r.ok &&
      !/not (found|installed)|no .*(plugin|marketplace)/i.test(r.output)
    ) {
      problems.push(`claude ${args.join(' ')}: ${r.output}`);
    }
  }
  await fs.rm(dir, { recursive: true, force: true });
  await dropEmptyPluginKeys(path.join(getClaudeConfigDir(), 'settings.json'));
  return problems;
};
