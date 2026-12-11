// The welcome logo on a compiled Claude Code (Bun AOT, 2.1.339+).
//
// Such a build carries no JavaScript, so the face-welcome patch cannot reach
// the logo. Claude Code's own mod API can: the logo is the `Welcome` render
// site, and a `ui.render` hook that answers a tree draws it instead. The mod
// lives in a local marketplace under the tweakcc config folder and is
// installed with Claude Code's own `plugin` commands, so it survives Claude
// Code updates and is undone with `--face original`.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

import { CONFIG_DIR } from './config';
import { COPILOT_WELCOME_PALETTE, getClaudeConfigDir } from './faces';
import type { FaceWelcomePalette } from './patches/faceCopilot';
import { debug } from './utils';

export const WELCOME_MOD_MARKETPLACE = 'tweakcc-face';
export const WELCOME_MOD_NAME = 'copilot-welcome';
export const WELCOME_MOD_ID = `${WELCOME_MOD_NAME}@${WELCOME_MOD_MARKETPLACE}`;

export const WELCOME_MOD_DIR = () => path.join(CONFIG_DIR, 'mod');

/**
 * The hooks module: the Copilot welcome box of the face-welcome patch, drawn
 * through Claude Code's mod API. The API has no one-sided border, so the line
 * left of "Getting started" is a column of box-drawing bars.
 */
export const welcomeModRegister = (
  palette: FaceWelcomePalette = COPILOT_WELCOME_PALETTE
): string => `import type { Register } from 'claude-code';

// tweakcc-face: the Copilot-style welcome box in place of Claude Code's logo.
const P = ${JSON.stringify(palette)};

// "Sonnet 5.5 with high effort" -> "Sonnet v5.5"; no model -> "Claude Code v<version>".
const heading = (model: string, version: string): string => {
  const m = (model || '').replace(/ with [\\w-]+ effort$/, '').trim();
  if (!m) return 'Claude Code v' + version;
  const k = m.match(/^(.*?\\D)\\s+(\\d+(?:\\.\\d+)*)(.*)$/);
  return k ? k[1] + ' v' + k[2] + k[3] : m;
};

export const register: Register = on => {
  on('ui.render', { component: 'Welcome' }, ($, e) => {
    const { Box, Text } = $.ui.resolve(e);
    const { version, model } = e.props;
    const columns = e.viewport?.columns ?? 80;
    return (
      <Box
        borderStyle="round"
        borderColor={P.border}
        paddingX={2}
        paddingY={1}
        flexDirection="row"
        gap={2}
        alignItems="center"
      >
        <Box flexDirection="column" flexShrink={0}>
          <Text color={P.blue}>╭─╮╭─╮</Text>
          <Text color={P.blue}>╰─╯╰─╯</Text>
          <Text>
            <Text color={P.purple}>█</Text>{' '}
            <Text color={P.green}>▘▝</Text>{' '}
            <Text color={P.purple}>█</Text>
          </Text>
          <Text color={P.purple}> ▔▔▔▔ </Text>
        </Box>
        <Box flexDirection="column" flexShrink={0}>
          <Text color={P.gray}>{heading(model, version) + ' uses AI.'}</Text>
          <Text color={P.gray}>Check for mistakes.</Text>
        </Box>
        {columns >= 100 ? (
          <Box flexDirection="row" marginLeft={1} gap={2}>
            <Box flexDirection="column" flexShrink={0}>
              <Text color={P.border}>│</Text>
              <Text color={P.border}>│</Text>
              <Text color={P.border}>│</Text>
            </Box>
            <Box flexDirection="column">
              <Text color={P.blue} bold>
                Getting started
              </Text>
              <Text color={P.gray}>
                Ask a question or describe a task to get going
              </Text>
              <Text color={P.gray}>
                <Text color={P.white}>/model</Text> — Switch models
              </Text>
            </Box>
          </Box>
        ) : null}
      </Box>
    );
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
          'The Copilot-style welcome box of tweakcc-face, for compiled Claude Code builds.',
        license: 'MIT',
      },
      null,
      2
    ) + '\n',
  [`${WELCOME_MOD_NAME}/hooks/hooks.json`]:
    JSON.stringify({ modules: ['./register.tsx'] }) + '\n',
  [`${WELCOME_MOD_NAME}/hooks/register.tsx`]: welcomeModRegister(),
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
