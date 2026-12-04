import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Command } from 'commander';
import chalk from 'chalk';

import { CONFIG_DIR, readConfigFile, updateConfigFile } from './config';
import { enableDebug, enableVerbose, removeAsideCopies } from './utils';
import { fileLooksPatched } from './patchMarkers';
import { startupCheck } from './startup';
import {
  findClaudeCodeInstallation,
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
  parseFaceArg,
  readFaceState,
  writeFaceState,
} from './faces';
import { applyPatches, copilotPatches } from './apply';
import { PatchResult } from './patches/index';
import { TWEAKCC_VERSION } from './packageMeta';
import { FaceId } from './types';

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
async function applyFace(face: FaceId): Promise<void> {
  const label = FACE_CHOICES.find(c => c.id === face)!.label;
  console.log(`Face: ${label}`);

  const { startupCheckInfo } = await startupCheck({ interactive: false });
  if (!startupCheckInfo) {
    console.error(formatNotFoundError());
    process.exit(1);
  }
  const { ccInstInfo } = startupCheckInfo;
  console.log(
    `Claude Code ${ccInstInfo.version}: ${ccInstInfo.nativeInstallationPath ?? ccInstInfo.cliPath}`
  );

  const state = await readFaceState();

  if (face === 'copilot') {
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

  await writeFaceState({
    face,
    previousTheme: theme.previousTheme,
    ...(face === 'copilot' && {
      statusline: COPILOT_STATUSLINE,
      spinner: copilotSpinnerVerb(),
    }),
    updatedAt: new Date().toISOString(),
  });
  console.log(chalk.dim(`Face state: ${FACE_STATE_FILE()}`));

  console.log(
    chalk.green(
      face === 'copilot'
        ? 'Copilot face applied. Start a new Claude Code session to see it.'
        : 'Original face restored. Start a new Claude Code session to see it.'
    )
  );
}

const AUTO_LOG = path.join(CONFIG_DIR, 'auto.log');
const AUTO_LOCK = path.join(CONFIG_DIR, 'auto.lock');
// The version whose patches failed: not retried every run, only when the
// version changes again (or when this file is deleted).
const AUTO_FAILED = path.join(CONFIG_DIR, 'auto-failed.txt');
// A run takes a minute or two; a lock older than this was left by a crash.
const STALE_LOCK_MS = 30 * 60 * 1000;

/** In --auto mode output goes to auto.log (there is no terminal to show it). */
function logToFile(): void {
  chalk.level = 0;
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  const write =
    (original: (...a: unknown[]) => void) =>
    (...args: unknown[]) => {
      const line = args.map(String).join(' ');
      fs.appendFileSync(
        AUTO_LOG,
        `${new Date().toISOString()} ${line}
`
      );
      original(...args);
    };
  console.log = write(console.log);
  console.warn = write(console.warn);
  console.error = write(console.error);
}

function takeLock(): boolean {
  try {
    fs.writeFileSync(AUTO_LOCK, String(process.pid), { flag: 'wx' });
    return true;
  } catch {
    const age = Date.now() - fs.statSync(AUTO_LOCK).mtimeMs;
    if (age < STALE_LOCK_MS) return false;
    fs.rmSync(AUTO_LOCK, { force: true });
    return takeLock();
  }
}

/**
 * --auto: keeps the chosen face after Claude Code updates itself. An update
 * replaces the binary and with it the patches, so when the face is Copilot
 * and the installed binary no longer carries the patch marker, the face is
 * applied again (the new version is backed up first, as on any run). With the
 * original face, or a binary still patched, it does nothing.
 */
async function autoMode(): Promise<void> {
  const state = await readFaceState();
  if (state?.face !== 'copilot') return;
  // Keep the spinner text the face was applied with (cara.ps1 passes the
  // personal one through the environment, which a scheduled run does not have).
  if (!process.env.TWEAKCC_FACE_SPINNER?.trim() && state.spinner) {
    process.env.TWEAKCC_FACE_SPINNER = state.spinner;
  }

  const config = await readConfigFile();
  const ccInstInfo = await findClaudeCodeInstallation(config, {
    interactive: false,
  });
  if (!ccInstInfo) return;
  const target = ccInstInfo.nativeInstallationPath ?? ccInstInfo.cliPath!;
  await removeAsideCopies(target);
  if (await fileLooksPatched(target)) return;
  const failedBefore = fs.existsSync(AUTO_FAILED)
    ? fs.readFileSync(AUTO_FAILED, 'utf8').trim()
    : '';
  if (failedBefore === ccInstInfo.version) return;

  if (!takeLock()) return;
  // applyFace exits the process on a failure, so `finally` would not run.
  process.on('exit', code => {
    if (code !== 0) fs.writeFileSync(AUTO_FAILED, ccInstInfo.version);
    fs.rmSync(AUTO_LOCK, { force: true });
  });
  logToFile();
  console.log(
    `Claude Code ${ccInstInfo.version} has no face (updated?): applying Copilot again.`
  );
  await applyFace('copilot');
  fs.rmSync(AUTO_FAILED, { force: true });
}

const program = new Command()
  .name('tweakcc-face')
  .description(
    'Gives Claude Code the look of the GitHub Copilot CLI, and takes it back off.'
  )
  .version(TWEAKCC_VERSION)
  .option(
    '--face [name]',
    'face to apply: copilot or original (asks when no name is given)'
  )
  .option('--restore', 'same as --face original')
  .option(
    '--auto',
    'apply the Copilot face again if a Claude Code update removed it (for a scheduled task)'
  )
  .option('-d, --debug', 'show debug output')
  .option('-v, --verbose', 'show the diff of every patch')
  .parse();

const options = program.opts<{
  face?: string | true;
  restore?: boolean;
  auto?: boolean;
  debug?: boolean;
  verbose?: boolean;
}>();
if (options.debug) enableDebug();
if (options.verbose) enableVerbose();

try {
  if (options.auto) {
    await autoMode();
    process.exit(0);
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
  await applyFace(face);
  process.exit(0);
} catch (error) {
  if (error instanceof InstallationDetectionError) {
    console.error(chalk.red(`Error: ${error.message}`));
    process.exit(1);
  }
  throw error;
}
