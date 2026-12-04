import * as fsSync from 'fs';
import fs from 'node:fs/promises';
import * as path from 'path';
import * as os from 'os';
import * as crypto from 'crypto';
import { oneByteText } from './oneByteText';

let isDebugModeOn = false;
let isVerboseModeOn = false;
const isShowUnchangedOn = false;

export const isDebug = (): boolean => {
  return isDebugModeOn;
};
export const isVerbose = (): boolean => {
  return isVerboseModeOn;
};
export const isShowUnchanged = (): boolean => {
  return isShowUnchangedOn;
};
export const enableDebug = (): void => {
  isDebugModeOn = true;
};
export const enableVerbose = (): void => {
  isVerboseModeOn = true;
  isDebugModeOn = true; // Verbose implies debug
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const debug = (message: any, ...optionalParams: any[]) => {
  if (isDebug()) {
    console.log(message, ...optionalParams);
  }
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const verbose = (message: any, ...optionalParams: any[]) => {
  if (isVerbose()) {
    console.log(message, ...optionalParams);
  }
};

/**
 * Rewrite every non-ASCII (>= U+0080) code unit as a `\uXXXX` escape so the
 * result is pure ASCII while parsing back to the identical JS string.
 *
 * Claude Code ships as a Bun standalone binary whose `cli.js` module is stored
 * with esbuild's `charset=ascii` output — i.e. all non-ASCII is already emitted
 * as `\uXXXX` escapes, so the module's source bytes are pure ASCII and Bun keeps
 * them as a Latin-1 (1 byte/char) string. Any *raw* multibyte UTF-8 we splice
 * into that source is therefore read back one byte per char at runtime, turning
 * e.g. `┃` (E2 94 83) into `â` + two control chars (classic mojibake).
 *
 * Apply this to any non-ASCII string value — or to `JSON.stringify(...)` output
 * — before embedding it into the patched source. It is safe to run over
 * JSON.stringify output and over freshly-built string/template-literal contents
 * because a raw non-ASCII char is never preceded there by a lone backslash.
 */
export const escapeNonAscii = (s: string): string =>
  oneByteText(
    s.replace(
      /[\u0080-\uffff]/g,
      c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')
    )
  );

// Hashes a file in chunks efficiently.
export async function hashFileInChunks(
  filePath: string,
  algorithm: string = 'sha256',
  chunkSize: number = 64 * 1024
) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash(algorithm);
    const stream = fsSync.createReadStream(filePath, {
      highWaterMark: chunkSize,
    });

    stream.on('data', chunk => {
      hash.update(chunk);
    });

    stream.on('end', () => {
      resolve(hash.digest('hex'));
    });

    stream.on('error', error => {
      reject(error);
    });
  });
}

/**
 * The mode a replacement should land with: the destination's current mode, or
 * 0o755 when it does not exist yet or cannot be stat'd.
 */
async function modeToPreserve(
  filePath: string,
  operation: string
): Promise<number> {
  try {
    const stats = await fs.stat(filePath);
    debug(
      `[${operation}] Original file mode for ${filePath}: ${(stats.mode & parseInt('777', 8)).toString(8)}`
    );
    return stats.mode;
  } catch (error) {
    debug(
      `[${operation}] Could not stat ${filePath} (error: ${error}), using default mode 755`
    );
    return 0o755;
  }
}

/**
 * Stage `write` into a sibling temp file, give it `mode`, then rename it onto
 * `filePath`.
 *
 * rename(2) is atomic within a filesystem and points the directory entry at a
 * NEW inode, which is what actually breaks a hard link (e.g. Bun's). Unlinking
 * the destination first, as this used to, broke the link just as well but
 * opened a window — the length of a 300-750 MB write — in which the install had
 * no working binary at all: an ENOSPC, EIO, OOM or Ctrl-C in that window left a
 * truncated, non-executable stub and only a reinstall recovered. On macOS the
 * rename is also required for its own sake; replacing the bytes of the existing
 * inode in place revives a "Code Signature Invalid" SIGKILL.
 */
/** Suffix of the copies a running executable is moved aside to on Windows. */
export const ASIDE_SUFFIX = '.tweakcc-old-';

/**
 * Renames `src` onto `dest`. On Windows a running executable cannot be
 * replaced, but it can be renamed: when the plain rename is refused, `dest` is
 * moved aside to `<dest>.tweakcc-old-<time>` first — what Claude Code's own
 * updater does with `claude.exe.old.*`. Sessions already open keep running
 * from the moved copy; new ones start the new file. The copy is removed later
 * by `removeAsideCopies`, once nothing runs from it.
 */
export async function renameOver(src: string, dest: string): Promise<void> {
  try {
    await fs.rename(src, dest);
    return;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (
      process.platform !== 'win32' ||
      !['EPERM', 'EACCES', 'EBUSY'].includes(code ?? '')
    ) {
      throw error;
    }
  }
  const aside = `${dest}${ASIDE_SUFFIX}${Date.now()}`;
  await fs.rename(dest, aside);
  try {
    await fs.rename(src, dest);
  } catch (error) {
    await fs.rename(aside, dest);
    throw error;
  }
  debug(`Moved the running ${dest} aside to ${aside}`);
}

/** Deletes the copies `renameOver` moved aside, skipping any still running. */
export async function removeAsideCopies(filePath: string): Promise<void> {
  const dir = path.dirname(filePath);
  const prefix = path.basename(filePath) + ASIDE_SUFFIX;
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch {
    return;
  }
  for (const name of names.filter(n => n.startsWith(prefix))) {
    await fs.rm(path.join(dir, name), { force: true }).catch(() => {});
  }
}

async function stageAndRename(
  filePath: string,
  mode: number,
  operation: string,
  write: (tmpPath: string) => Promise<void>
): Promise<void> {
  const tmpPath = `${filePath}.tweakcc-tmp-${process.pid}`;
  try {
    await write(tmpPath);
    await fs.chmod(tmpPath, mode);
    await renameOver(tmpPath, filePath);
  } catch (error) {
    try {
      await fs.unlink(tmpPath);
    } catch {
      // best-effort temp cleanup; the original is still intact either way
    }
    throw error;
  }
  debug(
    `[${operation}] Replaced ${filePath} via atomic rename, mode ${(mode & parseInt('777', 8)).toString(8)}`
  );
}

/**
 * Replaces a file's content while breaking hard links and preserving permissions.
 * This is essential when modifying files that may be hard-linked (e.g., by Bun).
 *
 * @param filePath - The path to the file to replace
 * @param newContent - The new content to write to the file
 * @param operation - Optional description for debug logging (e.g., "restore", "patch")
 */
export async function replaceFileBreakingHardLinks(
  filePath: string,
  newContent: string | Buffer,
  operation: string = 'replace'
): Promise<void> {
  const mode = await modeToPreserve(filePath, operation);
  await stageAndRename(filePath, mode, operation, tmpPath =>
    fs.writeFile(tmpPath, newContent)
  );
}

/**
 * Same guarantees as `replaceFileBreakingHardLinks`, but copies from a source
 * file instead of taking the bytes in memory. Restoring a native install means
 * moving up to 750 MB, and buffering that only to hand it straight to a write
 * costs the peak RSS for no benefit.
 */
export async function replaceFileFromSourceBreakingHardLinks(
  filePath: string,
  sourcePath: string,
  operation: string = 'replace'
): Promise<void> {
  const mode = await modeToPreserve(filePath, operation);
  await stageAndRename(filePath, mode, operation, tmpPath =>
    fs.copyFile(sourcePath, tmpPath)
  );
}

export async function doesFileExist(filePath: string): Promise<boolean> {
  try {
    await fs.stat(filePath);
    return true;
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      (error.code === 'ENOENT' ||
        error.code === 'ENOTDIR' ||
        error.code === 'EACCES' ||
        error.code === 'EPERM')
    ) {
      return false;
    }
    throw error;
  }
}

// Helper function to expand ~ in paths
export const expandTilde = (filepath: string): string => {
  if (filepath.startsWith('~')) {
    return path.join(os.homedir(), filepath.slice(1));
  }
  return filepath;
};

/**
 * Compares two semantic versions.
 * Returns: positive if a > b, negative if a < b, 0 if equal
 */
export const compareSemverVersions = (a: string, b: string): number => {
  const parseVersion = (v: string): [number, number, number] => {
    const parts = v.split('.').map(Number);
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
  };

  const aParts = parseVersion(a);
  const bParts = parseVersion(b);

  if (aParts[0] !== bParts[0]) return aParts[0] - bParts[0];
  if (aParts[1] !== bParts[1]) return aParts[1] - bParts[1];
  return aParts[2] - bParts[2];
};
