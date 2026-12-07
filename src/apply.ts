// Applies a face to the Claude Code installation: extracts the JavaScript
// (from the pristine backup when there is one), runs the face patches and
// writes the result back — repacking the native binary, or replacing cli.js
// for an npm install.

import * as fs from 'node:fs/promises';
import * as fsSync from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import {
  CONFIG_DIR,
  NATIVE_BINARY_BACKUP_FILE,
  updateConfigFile,
} from './config';
import { ClaudeCodeInstallationInfo } from './types';
import {
  debug,
  isDebug,
  renameOver,
  replaceFileBreakingHardLinks,
} from './utils';
import {
  extractClaudeJsFromNativeInstallation,
  repackNativeInstallation,
} from './nativeInstallationLoader';
import {
  restoreClijsFromBackup,
  restoreNativeBinaryFromBackup,
} from './installationBackup';
import { FacePatch, PatchResult, runPatches } from './patches/index';
import { writeThinkingVerbs } from './patches/thinkingVerbs';
import { writeThinkerSymbolChars } from './patches/thinkerSymbolChars';
import { writeThinkerSymbolWidthLocation } from './patches/thinkerSymbolWidth';
import { writeThinkerSymbolMirrorOption } from './patches/thinkerMirrorOption';
import { writeInputBoxBorder } from './patches/inputBorderBox';
import { writeInputChevronColor } from './patches/inputChevronColor';
import {
  writeFaceBypassColor,
  writeFaceUserPointerColor,
  writeFaceWelcome,
} from './patches/faceCopilot';
import { writeFaceInputBand } from './patches/faceInputBand';
import {
  COPILOT_BYPASS_THEME_KEY,
  COPILOT_INPUT_BAND,
  COPILOT_POINTER_COLOR,
  COPILOT_SPINNER_PHASES,
  COPILOT_WELCOME_PALETTE,
  copilotSpinnerVerb,
} from './faces';

/** The patches of the Copilot face, in the order they are applied. */
export const copilotPatches = (): FacePatch[] => [
  {
    id: 'thinking-verbs',
    name: 'Spinner text',
    // keepPastTense: "Baked for 3s" must not become "Trabalhando for 3s".
    fn: c =>
      writeThinkingVerbs(c, [copilotSpinnerVerb()], { keepPastTense: true }),
  },
  {
    id: 'thinker-symbol-chars',
    name: 'Spinner symbol',
    fn: c => writeThinkerSymbolChars(c, COPILOT_SPINNER_PHASES),
  },
  {
    id: 'thinker-symbol-width',
    name: 'Spinner symbol width',
    fn: c =>
      writeThinkerSymbolWidthLocation(
        c,
        Math.max(...COPILOT_SPINNER_PHASES.map(p => p.length)) + 1
      ),
  },
  {
    id: 'thinker-symbol-mirror',
    name: 'Spinner without mirroring',
    fn: c => writeThinkerSymbolMirrorOption(c, false),
  },
  {
    id: 'input-box-border',
    name: 'Input without border',
    fn: c => writeInputBoxBorder(c, true),
  },
  {
    id: 'input-chevron-color',
    name: 'Input chevron colour',
    fn: c => writeInputChevronColor(c, COPILOT_POINTER_COLOR),
  },
  {
    // After input-box-border: it redraws the rules that one blanks.
    id: 'face-input-band',
    name: 'Input band',
    fn: c => writeFaceInputBand(c, COPILOT_INPUT_BAND),
  },
  {
    id: 'face-welcome',
    name: 'Welcome box',
    fn: c => writeFaceWelcome(c, COPILOT_WELCOME_PALETTE),
  },
  {
    id: 'face-bypass-color',
    name: '"bypass permissions" colour',
    fn: c => writeFaceBypassColor(c, COPILOT_BYPASS_THEME_KEY),
  },
  {
    id: 'face-user-pointer-color',
    name: 'User message pointer colour',
    fn: c => writeFaceUserPointerColor(c, COPILOT_POINTER_COLOR),
  },
];

// The first run of a freshly written ~380 MB binary can be held: the patch
// invalidates its signature, so on Windows the antivirus scans it and may wait
// for a cloud verdict on a file it has never seen ("block at first sight"),
// with the process silent meanwhile. The verdict is kept per file hash, so a
// later run of the same bytes starts at once. A timed-out run is retried
// instead of failing the apply.
const SANITY_CHECK_TIMEOUT_MS = 60000;
const SANITY_CHECK_ATTEMPTS = 5;

const assertNativeBinaryStarts = (binaryPath: string) => {
  let started = Date.now();
  let result = spawnSync(binaryPath, ['--version'], {
    encoding: 'utf8',
    timeout: SANITY_CHECK_TIMEOUT_MS,
  });
  for (
    let attempt = 2;
    attempt <= SANITY_CHECK_ATTEMPTS &&
    (result.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT';
    attempt++
  ) {
    if (attempt === 2) {
      console.log(
        'The new claude.exe has not answered yet: the antivirus is probably ' +
          'checking it (first run of a new file). Waiting…'
      );
    }
    started = Date.now();
    result = spawnSync(binaryPath, ['--version'], {
      encoding: 'utf8',
      timeout: SANITY_CHECK_TIMEOUT_MS,
    });
  }
  const elapsed = ((Date.now() - started) / 1000).toFixed(1);
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  if (
    result.error ||
    result.status !== 0 ||
    /Expected CommonJS module|Bun v|TypeError/.test(output)
  ) {
    const errno = result.error as NodeJS.ErrnoException | undefined;
    const reason =
      errno?.code === 'ETIMEDOUT'
        ? `no answer in ${SANITY_CHECK_ATTEMPTS} tries of ${SANITY_CHECK_TIMEOUT_MS / 1000}s`
        : errno
          ? `could not run it: ${errno.code ?? ''} ${errno.message}`.trim()
          : result.signal
            ? `killed by ${result.signal} after ${elapsed}s`
            : `exit code ${result.status} after ${elapsed}s`;
    const error = new Error(
      `Patched native binary failed startup sanity check (${binaryPath}): ` +
        `${reason}.` +
        (output.trim() ? `\n${output.trim()}` : '\n(no output)')
    );
    error.stack = error.message;
    throw error;
  }
};

const readClaudeJs = async (
  ccInstInfo: ClaudeCodeInstallationInfo
): Promise<{ content: string; clearBytecode: boolean }> => {
  if (ccInstInfo.nativeInstallationPath) {
    // Start from the pristine binary, then extract from the backup when there
    // is one (the installed binary may still carry an older face).
    await restoreNativeBinaryFromBackup(ccInstInfo);
    const backupExists = fsSync.existsSync(NATIVE_BINARY_BACKUP_FILE);
    const source = backupExists
      ? NATIVE_BINARY_BACKUP_FILE
      : ccInstInfo.nativeInstallationPath;
    debug(`Extracting claude.js from ${source}`);

    const { data, clearBytecode, error } =
      await extractClaudeJsFromNativeInstallation(source, ccInstInfo.version);
    if (!data) {
      throw new Error(
        `Failed to extract claude.js from the native installation${error ? `: ${error}` : ''}`
      );
    }
    return { content: data.toString('utf8'), clearBytecode };
  }

  await restoreClijsFromBackup(ccInstInfo);
  if (!ccInstInfo.cliPath) {
    throw new Error('cliPath is required for npm installations');
  }
  return {
    content: await fs.readFile(ccInstInfo.cliPath, 'utf8'),
    clearBytecode: false,
  };
};

/**
 * Applies the patches to Claude Code. Nothing is written when any patch fails:
 * the installation is left exactly as it was found.
 */
export const applyPatches = async (
  ccInstInfo: ClaudeCodeInstallationInfo,
  patches: FacePatch[]
): Promise<PatchResult[]> => {
  const { content: original, clearBytecode } = await readClaudeJs(ccInstInfo);
  const { content, results } = runPatches(original, patches);

  const failed = results.filter(r => r.failed);
  if (failed.length > 0) return results;

  if (ccInstInfo.nativeInstallationPath) {
    const modified = Buffer.from(content, 'utf8');
    // ~80 MB: only kept when debugging (--debug).
    const patchedPath = path.join(CONFIG_DIR, 'native-claudejs-patched.js');
    if (isDebug()) {
      fsSync.writeFileSync(patchedPath, modified);
      debug(`Saved patched JS to ${patchedPath}`);
    } else {
      fsSync.rmSync(patchedPath, { force: true });
    }

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tweakcc-face-'));
    const tempBinary = path.join(
      tempDir,
      path.basename(ccInstInfo.nativeInstallationPath)
    );
    try {
      await fs.copyFile(ccInstInfo.nativeInstallationPath, tempBinary);
      await fs.chmod(
        tempBinary,
        fsSync.statSync(ccInstInfo.nativeInstallationPath).mode
      );
      await repackNativeInstallation(
        tempBinary,
        modified,
        tempBinary,
        clearBytecode
      );
      assertNativeBinaryStarts(tempBinary);
      // Land it with a same-directory rename: the live path gets a new inode
      // (macOS caches code signatures per vnode). On Windows a binary in use
      // by an open session is moved aside first (see renameOver).
      const finalPath = ccInstInfo.nativeInstallationPath;
      const staged = path.join(
        path.dirname(finalPath),
        `.${path.basename(finalPath)}.tweakcc-face-${process.pid}`
      );
      try {
        await fs.copyFile(tempBinary, staged);
        await fs.chmod(staged, fsSync.statSync(finalPath).mode);
        await renameOver(staged, finalPath);
      } catch (e) {
        await fs.rm(staged, { force: true });
        throw e;
      }
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  } else {
    await replaceFileBreakingHardLinks(ccInstInfo.cliPath!, content, 'patch');
  }

  await updateConfigFile(cfg => {
    cfg.changesApplied = true;
  });
  return results;
};
