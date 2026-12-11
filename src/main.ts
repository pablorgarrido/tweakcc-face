import { createInterface } from 'node:readline/promises';
import { Command } from 'commander';
import chalk from 'chalk';

import { updateConfigFile } from './config';
import { enableDebug, enableVerbose, removeAsideCopies } from './utils';
import { startupCheck } from './startup';
import {
  formatNotFoundError,
  InstallationDetectionError,
} from './installationDetection';
import {
  restoreClijsFromBackup,
  restoreNativeBinaryFromBackup,
} from './installationBackup';
import {
  applyFaceTheme,
  COPILOT_STATUSLINE,
  copilotSpinnerVerb,
  FACE_CHOICES,
  FACE_STATE_FILE,
  FaceState,
  parseFaceArg,
  readFaceState,
  writeFaceState,
} from './faces';
import {
  applyAntigravityFace,
  getAntigravityConfigDir,
  isAntigravityInstalled,
  parseTargetArg,
} from './antigravity';
import { applyPatches, copilotPatches } from './apply';
import { PatchResult } from './patches/index';
import { TWEAKCC_VERSION } from './packageMeta';
import { isAotNativeInstallation } from './nativeInstallationLoader';
import {
  installWelcomeMod,
  removeWelcomeMod,
  WELCOME_MOD_ID,
} from './welcomeMod';
import { FaceId, TargetId } from './types';

async function chooseFace(): Promise<FaceId> {
  if (!process.stdin.isTTY) {
    console.error(
      chalk.red(
        'Error: no terminal to ask in. Name the face: --face copilot or --face original'
      )
    );
    process.exit(1);
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log('Which face should Claude Code have?');
    FACE_CHOICES.forEach((c, i) => console.log(`  ${i + 1}) ${c.label}`));
    for (;;) {
      const answer = (await rl.question('> ')).trim();
      const chosen =
        FACE_CHOICES[Number(answer) - 1]?.id ?? parseFaceArg(answer);
      if (chosen) return chosen;
      console.log(chalk.yellow(`Type 1-${FACE_CHOICES.length}.`));
    }
  } finally {
    rl.close();
  }
}

function printPatchResults(results: PatchResult[]): void {
  for (const r of results) {
    const mark = r.failed
      ? chalk.red('✗')
      : r.partial
        ? chalk.yellow('~')
        : r.applied
          ? chalk.green('✓')
          : chalk.dim('=');
    const details = r.failed ? ' (failed)' : r.details ? ` (${r.details})` : '';
    console.log(`  ${mark} ${r.name}${details}`);
  }
}

/**
 * Applies a face:
 *  - copilot: the face patches, a native Claude Code custom theme selected in
 *    settings.json, and face.json for the status line.
 *  - original: restores the binary from the backup, puts the previous theme
 *    back and removes the face's theme file.
 */
async function applyClaudeTarget(
  face: FaceId,
  state: FaceState | null
): Promise<Omit<FaceState, 'updatedAt' | 'antigravity'> | null> {
  let startupCheckInfo;
  try {
    ({ startupCheckInfo } = await startupCheck({ interactive: false }));
  } catch (error) {
    if (error instanceof InstallationDetectionError) {
      return null;
    }
    throw error;
  }
  if (!startupCheckInfo) {
    return null;
  }
  const { ccInstInfo } = startupCheckInfo;
  // Copies an earlier run moved aside while a session was using them.
  await removeAsideCopies(
    ccInstInfo.nativeInstallationPath ?? ccInstInfo.cliPath!
  );
  console.log(
    `Claude Code ${ccInstInfo.version}: ${ccInstInfo.nativeInstallationPath ?? ccInstInfo.cliPath}`
  );

  // Claude Code 2.1.339+ is compiled ahead of time: no JavaScript to patch.
  // The face then comes from the settings alone (theme and spinner text).
  const aot =
    !!ccInstInfo.nativeInstallationPath &&
    (await isAotNativeInstallation(ccInstInfo.nativeInstallationPath));
  let binaryPatched = false;

  if (aot) {
    console.log(
      chalk.yellow(
        `Claude Code ${ccInstInfo.version} is compiled (Bun AOT): its binary cannot be patched, so it is left as it is.` +
          (face === 'copilot'
            ? '\nApplied through settings: colours (theme) and spinner text; ' +
              'the Copilot welcome box is drawn by a Claude Code mod. ' +
              'Not available on this build: input band without border, ' +
              'blinking cursor, pointer and "bypass permissions" colours.'
            : '')
      )
    );
  } else if (face === 'copilot') {
    const results = await applyPatches(ccInstInfo, copilotPatches());
    printPatchResults(results);
    const failed = results.filter(r => r.failed);
    if (failed.length > 0) {
      console.error(
        chalk.red(
          `${failed.length} face patch(es) failed: ${failed.map(r => r.id).join(', ')}. ` +
            'Claude Code and the theme were left as they were. This usually means ' +
            `Claude Code ${ccInstInfo.version} changed the code a patch looks for.`
        )
      );
      process.exit(1);
    }
    binaryPatched = true;
  } else {
    const restored = ccInstInfo.nativeInstallationPath
      ? await restoreNativeBinaryFromBackup(ccInstInfo)
      : await restoreClijsFromBackup(ccInstInfo);
    if (restored) {
      await updateConfigFile(c => {
        c.changesApplied = false;
      });
      console.log('Claude Code binary restored from the backup.');
    } else {
      console.log(
        chalk.yellow(
          'No backup found: the Claude Code binary was left as it is.'
        )
      );
    }
  }

  const theme = await applyFaceTheme(face, state);
  if (theme.spinnerChanged) {
    console.log(`Spinner text setting (spinnerVerbs) updated.`);
  }
  if (theme.before !== theme.after) {
    console.log(
      `Theme setting (${theme.settingsFile}): ${theme.before ?? '(unset)'} -> ${theme.after ?? '(unset)'}`
    );
    if (theme.backupFile) {
      console.log(chalk.dim(`  previous settings kept in ${theme.backupFile}`));
    }
  } else {
    console.log(`Theme setting unchanged: ${theme.after ?? '(unset)'}`);
  }

  // The welcome box: the patch draws the Copilot one; a compiled build gets
  // the mod that draws the same box in place of Claude Code's logo. Any other case takes the mod away.
  let welcomeMod = false;
  const claudeExe = ccInstInfo.nativeInstallationPath;
  if (claudeExe && face === 'copilot' && aot) {
    try {
      await installWelcomeMod(claudeExe);
      welcomeMod = true;
      console.log(`Welcome box drawn by the mod ${WELCOME_MOD_ID}.`);
    } catch (e) {
      console.log(
        chalk.yellow(
          `Welcome box left as it is: ${e instanceof Error ? e.message : String(e)}`
        )
      );
    }
  } else if (claudeExe) {
    for (const problem of await removeWelcomeMod(claudeExe)) {
      console.log(chalk.yellow(`Removing the welcome mod: ${problem}`));
    }
  }

  return {
    face,
    previousTheme: theme.previousTheme,
    previousSpinnerVerbs: theme.previousSpinnerVerbs,
    binaryPatched,
    welcomeMod,
    ...(face === 'copilot' && {
      statusline: COPILOT_STATUSLINE,
      spinner: copilotSpinnerVerb(),
    }),
  };
}

async function applyAntigravityTarget(
  face: FaceId,
  state: FaceState | null
): Promise<FaceState['antigravity'] | null> {
  if (!(await isAntigravityInstalled())) {
    return null;
  }
  const agyDir = getAntigravityConfigDir();
  console.log(`Antigravity CLI: ${agyDir}`);

  const agy = await applyAntigravityFace(face, state, agyDir);
  if (agy.colorSchemeBefore !== agy.colorSchemeAfter) {
    console.log(
      `Antigravity colorScheme (${agy.settingsFile}): ${agy.colorSchemeBefore ?? '(unset)'} -> ${agy.colorSchemeAfter ?? '(unset)'}`
    );
  } else {
    console.log(
      `Antigravity colorScheme unchanged: ${agy.colorSchemeAfter ?? '(unset)'}`
    );
  }
  if (agy.statusLineChanged) {
    console.log(
      `Antigravity statusLine ${face === 'copilot' ? 'configured' : 'restored'}: ${agy.statuslineFile}`
    );
  }
  if (agy.titleChanged) {
    console.log(
      `Antigravity title ${face === 'copilot' ? 'configured' : 'restored'}: ${agy.titleFile}`
    );
  }
  if (agy.backupFile) {
    console.log(chalk.dim(`  previous settings kept in ${agy.backupFile}`));
  }
  if (face === 'copilot') {
    console.log(
      chalk.yellow(
        'Antigravity CLI (agy) is a compiled Go binary: colours come from colorScheme "terminal" ' +
          '(pair with the "Copilot (tweakcc-face)" Windows Terminal scheme), plus custom statusLine and title scripts. ' +
          'Not supported by agy: welcome box, custom spinner, or borderless input band.'
      )
    );
  }
  return agy.nextState;
}

/**
 * Applies a face to the selected target(s):
 *  - copilot: applies the Copilot look (patches/theme/mod for Claude Code;
 *    colorScheme "terminal" + statusLine + title for Antigravity CLI).
 *  - original: restores binaries, settings, themes, and scripts.
 */
async function applyFace(face: FaceId, target: TargetId): Promise<void> {
  const label = FACE_CHOICES.find(c => c.id === face)!.label;
  console.log(`Face: ${label} (target: ${target})`);

  const state = await readFaceState();
  const wantClaude = target === 'claude' || target === 'all';
  const wantAgy = target === 'antigravity' || target === 'all';

  let claudeResult: Omit<FaceState, 'updatedAt' | 'antigravity'> | null = null;
  if (wantClaude) {
    claudeResult = await applyClaudeTarget(face, state);
    if (!claudeResult && target === 'claude') {
      console.error(formatNotFoundError());
      process.exit(1);
    }
    if (!claudeResult) {
      console.log(chalk.yellow('Claude Code not found: skipped.'));
    }
  }

  let agyResult: FaceState['antigravity'] | null = null;
  if (wantAgy) {
    agyResult = await applyAntigravityTarget(face, state);
    if (!agyResult && target === 'antigravity') {
      console.error(
        chalk.red(
          `Error: Antigravity CLI not found (${getAntigravityConfigDir()} or "agy" in PATH).`
        )
      );
      process.exit(1);
    }
    if (!agyResult) {
      console.log(chalk.yellow('Antigravity CLI not found: skipped.'));
    }
  }

  if (!claudeResult && !agyResult) {
    console.error(
      chalk.red('Error: neither Claude Code nor Antigravity CLI was found.')
    );
    process.exit(1);
  }

  const nextState: FaceState = claudeResult
    ? {
        ...claudeResult,
        ...(state?.antigravity && !agyResult
          ? { antigravity: state.antigravity }
          : {}),
        ...(agyResult ? { antigravity: agyResult } : {}),
        updatedAt: new Date().toISOString(),
      }
    : {
        ...(state ?? { face, previousTheme: null }),
        ...(face === 'copilot' && {
          statusline: COPILOT_STATUSLINE,
          spinner: copilotSpinnerVerb(),
        }),
        ...(agyResult ? { antigravity: agyResult } : {}),
        updatedAt: new Date().toISOString(),
      };

  await writeFaceState(nextState);
  console.log(chalk.dim(`Face state: ${FACE_STATE_FILE()}`));

  console.log(
    chalk.green(
      face === 'copilot'
        ? 'Copilot face applied. Start a new session to see it.'
        : 'Original face restored. Start a new session to see it.'
    )
  );
}

const program = new Command()
  .name('tweakcc-face')
  .description(
    'Gives Claude Code and Antigravity CLI the look of the GitHub Copilot CLI, and takes it back off.'
  )
  .version(TWEAKCC_VERSION)
  .option(
    '--face [name]',
    'face to apply: copilot or original (asks when no name is given)'
  )
  .option(
    '--target <name>',
    'target CLI: claude, antigravity (agy), or all',
    'claude'
  )
  .option('--restore', 'same as --face original')
  .option('-d, --debug', 'show debug output')
  .option('-v, --verbose', 'show the diff of every patch')
  .parse();

const options = program.opts<{
  face?: string | true;
  target: string;
  restore?: boolean;
  debug?: boolean;
  verbose?: boolean;
}>();
if (options.debug) enableDebug();
if (options.verbose) enableVerbose();

try {
  const target = parseTargetArg(options.target);
  if (!target) {
    console.error(
      chalk.red(
        `Error: unknown target "${options.target}". Use one of: claude, antigravity, all.`
      )
    );
    process.exit(1);
  }

  let face: FaceId | null;
  if (options.restore) face = 'original';
  else if (typeof options.face === 'string') face = parseFaceArg(options.face);
  else face = await chooseFace();

  if (!face) {
    console.error(
      chalk.red(
        `Error: unknown face "${options.face}". Use one of: copilot, original.`
      )
    );
    process.exit(1);
  }
  await applyFace(face, target);
  process.exit(0);
} catch (error) {
  if (error instanceof InstallationDetectionError) {
    console.error(chalk.red(`Error: ${error.message}`));
    process.exit(1);
  }
  throw error;
}
