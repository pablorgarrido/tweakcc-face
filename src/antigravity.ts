// tweakcc-face: Copilot visual configuration for Antigravity CLI (`agy`).
//
// Antigravity CLI is a compiled Go binary (bubbletea/lipgloss) with no embedded
// JavaScript and no UI-rendering hook API. What it supports officially is:
//  1. `colorScheme: "terminal"` so the TUI inherits the 16 ANSI colours from
//     Windows Terminal's `Copilot (tweakcc-face)` scheme.
//  2. `statusLine` command receiving session JSON on stdin and printing ANSI.
//  3. `title` command receiving session JSON on stdin and printing plain text.
//
// Everything lives in `<agy config>/settings.json` + two `.mjs` scripts, so it
// survives `agy update` and reverts cleanly on `--face original`.

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import which from 'which';

import {
  AntigravityFaceState,
  COPILOT_PALETTE,
  COPILOT_STATUSLINE,
  copilotSpinnerVerb,
  FaceState,
  readJsonObject,
  sameJson,
} from './faces';
import { FaceId, TargetId } from './types';

export const AGY_COLOR_SCHEME = 'terminal';
export const AGY_STATUSLINE_FILENAME = 'tweakcc-face-statusline.mjs';
export const AGY_TITLE_FILENAME = 'tweakcc-face-title.mjs';

/** Antigravity CLI config directory: AGY_CONFIG_DIR when set, else ~/.gemini/antigravity-cli. */
export const getAntigravityConfigDir = (): string =>
  process.env.AGY_CONFIG_DIR?.trim() ||
  path.join(os.homedir(), '.gemini', 'antigravity-cli');

/** Parses --target CLI values into a TargetId, or null when unrecognised. */
export const parseTargetArg = (value: string): TargetId | null => {
  const v = value.trim().toLowerCase();
  if (['claude', 'claude-code', 'cc'].includes(v)) return 'claude';
  if (['antigravity', 'agy'].includes(v)) return 'antigravity';
  if (['all', 'both', 'ambos', 'todos'].includes(v)) return 'all';
  return null;
};

export interface AntigravityCommandConfig {
  type: 'command';
  command: string;
  enabled: boolean;
}

/**
 * Formats the `node <script>` command string.
 * On Windows, `agy` runs commands via `cmd /c` with Go's `exec.Command`, which
 * escapes embedded double quotes (`\"`), causing Node to treat `"C:\..."` as a
 * literal relative filename. Avoid quotes whenever the path has no whitespace.
 */
export const formatNodeCommand = (scriptPath: string): string =>
  /\s/.test(scriptPath) ? `node "${scriptPath}"` : `node ${scriptPath}`;

/** Builds the `statusLine` settings object pointing to the generated ESM script. */
export const antigravityStatuslineCommand = (
  agyDir: string
): AntigravityCommandConfig => ({
  type: 'command',
  command: formatNodeCommand(path.join(agyDir, AGY_STATUSLINE_FILENAME)),
  enabled: true,
});

/** Builds the `title` settings object pointing to the generated ESM script. */
export const antigravityTitleCommand = (
  agyDir: string
): AntigravityCommandConfig => ({
  type: 'command',
  command: formatNodeCommand(path.join(agyDir, AGY_TITLE_FILENAME)),
  enabled: true,
});

const legacyQuotedCommand = (
  agyDir: string,
  filename: string
): AntigravityCommandConfig => ({
  type: 'command',
  command: `node "${path.join(agyDir, filename)}"`,
  enabled: true,
});

/**
 * Generates the self-contained Node ESM statusLine script for Antigravity CLI.
 * Runs cleanly under both `cmd /c` (Windows) and `sh -c` (Unix).
 */
export const antigravityStatuslineScript = (): string => {
  const fallbackPalette = {
    model: COPILOT_STATUSLINE.model,
    path: COPILOT_STATUSLINE.path,
    branch: COPILOT_STATUSLINE.branch,
    dim: COPILOT_STATUSLINE.dim,
    yellow: COPILOT_PALETTE.yellow,
    red: COPILOT_PALETTE.red,
  };
  return `// tweakcc-face: Copilot-styled 2-line status line for Antigravity CLI (agy).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const FALLBACK = ${JSON.stringify(fallbackPalette)};
const COMPACT_WARN_TOKENS = 300_000;
const COMPACT_TARGET_TOKENS = 400_000;

const QUOTA_META = {
  'gemini-5h': { order: 0, label: '5h', group: 'gemini' },
  'gemini-weekly': { order: 1, label: '7d', group: 'gemini' },
  '3p-5h': { order: 2, label: '5h_3P', group: '3p' },
  '3p-weekly': { order: 3, label: '7d_3P', group: '3p' },
};

const rgb = (hex, isBold = false) => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '';
  const n = parseInt(m[1], 16);
  const code = '38;2;' + (n >> 16) + ';' + ((n >> 8) & 255) + ';' + (n & 255);
  return '\\x1b[' + (isBold ? '1;' : '') + code + 'm';
};

const readFaceStatusline = () => {
  try {
    const dir = process.env.TWEAKCC_CONFIG_DIR?.trim() || path.join(os.homedir(), '.tweakcc');
    const parsed = JSON.parse(fs.readFileSync(path.join(dir, 'face.json'), 'utf8'));
    return parsed?.statusline || null;
  } catch {
    return null;
  }
};

const resolveGitBranch = (cwd, vcsType) => {
  if (!cwd || (vcsType && vcsType !== 'git')) return '';
  try {
    return execFileSync('git', ['-C', cwd, 'rev-parse', '--abbrev-ref', 'HEAD'], {
      encoding: 'utf8',
      timeout: 1000,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
};

const fmtTokens = n => {
  if (n >= 1_000_000) return \`\${+(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M\`;
  if (n >= 1_000) return \`\${Math.round(n / 1_000)}k\`;
  return String(n);
};

const fmtDuration = ms => {
  if (ms <= 0) return '--';
  const totalMin = Math.floor(ms / 60_000);
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  if (d > 0) return \`\${d}d\${h}h\`;
  if (h > 0) return \`\${h}h\${String(m).padStart(2, '0')}m\`;
  return \`\${m}m\`;
};

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  raw += chunk;
});
process.stdin.on('end', () => {
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return;
  }
  if (!payload || typeof payload !== 'object') return;

  const face = readFaceStatusline();
  const cModel = rgb(face?.model || FALLBACK.model, true);
  const cPath = rgb(face?.path || FALLBACK.path);
  const cGreen = rgb(face?.branch || FALLBACK.branch);
  const cDim = rgb(face?.dim || FALLBACK.dim);
  const cYellow = rgb(FALLBACK.yellow);
  const cRed = rgb(FALLBACK.red);
  const bold = '\\x1b[1m';
  const reset = '\\x1b[0m';
  const levelColor = pct => (pct >= 85 ? cRed : pct >= 60 ? cYellow : cGreen);

  const width = Math.max(10, Math.min(30, (payload.terminal_width || 100) - 70));
  const cw = payload.context_window || {};
  const windowSize = cw.context_window_size || 0;
  const usedPctRaw = typeof cw.used_percentage === 'number' ? cw.used_percentage : null;
  const usedPct = usedPctRaw !== null ? Math.max(0, Math.min(100, Math.round(usedPctRaw))) : 0;
  const usedTokens =
    windowSize > 0 && usedPctRaw !== null
      ? Math.round((usedPctRaw / 100) * windowSize)
      : (cw.total_input_tokens || 0);

  let line1;
  if (windowSize > 0) {
    const filled =
      usedTokens > 0 ? Math.max(1, Math.min(width, Math.round((usedPct / 100) * width))) : 0;
    const free = width - filled;
    let ctxColor;
    let compactHint = '';
    if (windowSize >= COMPACT_TARGET_TOKENS) {
      ctxColor =
        usedTokens >= COMPACT_TARGET_TOKENS
          ? cRed
          : usedTokens >= COMPACT_WARN_TOKENS
            ? cYellow
            : cGreen;
      if (usedTokens >= COMPACT_TARGET_TOKENS) {
        compactHint = \` \${bold}\${cRed}⚠ /compact\${reset}\`;
      }
    } else {
      ctxColor = levelColor(usedPct);
      if (usedPct >= 85) {
        compactHint = \` \${bold}\${cRed}⚠ /compact\${reset}\`;
      }
    }
    line1 = \`\${cDim}ctx \${reset}\${ctxColor}\${'█'.repeat(filled)}\${reset}\${cDim}\${'░'.repeat(free)}\${reset}\${bold}\${ctxColor} \${usedPct}%\${reset}\${cDim} \${fmtTokens(usedTokens)}/\${fmtTokens(windowSize)}\${reset}\${compactHint}\`;
  } else {
    line1 = \`\${cDim}ctx \${'░'.repeat(width)} 0% --\${reset}\`;
  }

  if (payload.quota && typeof payload.quota === 'object') {
    const activeQuotas = Object.entries(payload.quota)
      .filter(([, q]) => q && !q.disabled && typeof q.remaining_fraction === 'number')
      .sort(([a], [b]) => (QUOTA_META[a]?.order ?? 10) - (QUOTA_META[b]?.order ?? 10));
    let prevGroup = null;
    for (const [key, q] of activeQuotas) {
      const group = QUOTA_META[key]?.group ?? (key.startsWith('3p-') ? '3p' : 'other');
      const sep = prevGroup !== null && prevGroup !== group ? \`  \${cDim}│\${reset}  \` : '   ';
      prevGroup = group;
      const label =
        activeQuotas.length === 1
          ? 'quota'
          : (QUOTA_META[key]?.label ??
            key.replace(/^(?:gemini|claude)-/, '').replace('weekly', '7d'));
      const left = Math.max(0, Math.min(100, Math.round(q.remaining_fraction * 100)));
      const used = 100 - left;
      const resetMs =
        typeof q.reset_in_seconds === 'number' && q.reset_in_seconds > 0
          ? q.reset_in_seconds * 1000
          : q.reset_time
            ? Date.parse(q.reset_time) - Date.now()
            : 0;
      line1 += \`\${sep}\${cDim}\${label} \${reset}\${bold}\${levelColor(used)}\${left}%\${reset}\${cDim} livre · \${fmtDuration(resetMs)}\${reset}\`;
    }
  }

  const model = payload.model?.display_name || payload.model?.id || 'Antigravity';
  const rawEffort = payload.model?.effort;
  const effort = typeof rawEffort === 'string' ? rawEffort.trim() : '';
  const showEffort =
    effort && !model.toLowerCase().includes('(' + effort.toLowerCase() + ')');
  const effortStr = showEffort ? \` \${cDim}(\${effort})\${reset}\` : '';

  const cwd = payload.cwd || payload.workspace?.current_dir || process.cwd();
  const branch = resolveGitBranch(cwd, payload.vcs?.type);
  const branchStr = branch ? \` \${cDim}-\${reset} \${cGreen}branch: \${branch}\${reset}\` : '';
  const line2 = \`\${cModel}\${model}\${reset}\${effortStr}  \${cPath}"\${cwd}"\${reset}\${branchStr}\`;

  process.stdout.write(\`\${line1}\\n\${line2}\`);
});
`;
};

/**
 * Generates the self-contained Node ESM terminal title script for Antigravity CLI.
 * Outputs a single plain-text line (no ANSI codes, per Antigravity's title spec).
 */
export const antigravityTitleScript = (spinnerVerb: string): string =>
  `// tweakcc-face: Copilot-styled terminal title for Antigravity CLI (agy).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_VERB = ${JSON.stringify(spinnerVerb)};

const readSpinnerVerb = () => {
  try {
    const dir = process.env.TWEAKCC_CONFIG_DIR?.trim() || path.join(os.homedir(), '.tweakcc');
    const parsed = JSON.parse(fs.readFileSync(path.join(dir, 'face.json'), 'utf8'));
    return parsed?.spinner || DEFAULT_VERB;
  } catch {
    return DEFAULT_VERB;
  }
};

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  raw += chunk;
});
process.stdin.on('end', () => {
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return;
  }
  if (!payload || typeof payload !== 'object') return;

  const cwd = payload.cwd || payload.workspace?.current_dir || '';
  const folder = cwd ? path.basename(cwd) || cwd : 'antigravity';
  const model = payload.model?.display_name || payload.model?.id || '';
  const state = payload.agent_state || 'idle';
  const verb = readSpinnerVerb();

  let title;
  if (state === 'working' || state === 'tool_use') {
    title = \`_ \${verb}… · \${folder}\`;
  } else if (state === 'reviewing') {
    title = \`? Aguardando · \${folder}\`;
  } else if (state === 'error') {
    title = \`! Erro · \${folder}\`;
  } else {
    title = model ? \`❯ \${folder} — \${model}\` : \`❯ \${folder}\`;
  }

  process.stdout.write(title.replace(/[\\r\\n\\t]+/g, ' ').trim());
});
`;

interface KeySpec {
  key: 'colorScheme' | 'statusLine' | 'title';
  stateField: keyof Pick<
    AntigravityFaceState,
    'previousColorScheme' | 'previousStatusLine' | 'previousTitle'
  >;
  targetValue: unknown;
  legacyValues?: unknown[];
}

/**
 * Pure transition of Antigravity's `settings.json` for a face.
 *
 * - copilot: remembers previous values of `colorScheme`, `statusLine`, and
 *   `title` (preserving the first remembered value on re-apply) and writes
 *   Copilot settings.
 * - original: puts back remembered values (or deletes keys that were unset),
 *   only when the current value still matches ours so user edits made later
 *   are preserved.
 */
export const nextAntigravitySettings = (
  face: FaceId,
  settings: Record<string, unknown>,
  agyState: AntigravityFaceState | null | undefined,
  agyDir: string
): {
  settings: Record<string, unknown>;
  previousColorScheme: string | null;
  previousStatusLine: unknown;
  previousTitle: unknown;
} => {
  const specs: KeySpec[] = [
    {
      key: 'colorScheme',
      stateField: 'previousColorScheme',
      targetValue: AGY_COLOR_SCHEME,
    },
    {
      key: 'statusLine',
      stateField: 'previousStatusLine',
      targetValue: antigravityStatuslineCommand(agyDir),
      legacyValues: [legacyQuotedCommand(agyDir, AGY_STATUSLINE_FILENAME)],
    },
    {
      key: 'title',
      stateField: 'previousTitle',
      targetValue: antigravityTitleCommand(agyDir),
      legacyValues: [legacyQuotedCommand(agyDir, AGY_TITLE_FILENAME)],
    },
  ];

  const next = { ...settings };
  const remembered: Record<KeySpec['stateField'], unknown> = {
    previousColorScheme: null,
    previousStatusLine: null,
    previousTitle: null,
  };

  for (const { key, stateField, targetValue, legacyValues } of specs) {
    const current = settings[key] ?? null;
    const isOurs =
      sameJson(current, targetValue) ||
      (legacyValues?.some(v => sameJson(current, v)) ?? false);

    if (face === 'copilot') {
      const prior = agyState?.[stateField] ?? null;
      remembered[stateField] = isOurs ? prior : current;
      next[key] = targetValue;
    } else if (isOurs) {
      const prior = agyState?.[stateField] ?? null;
      if (prior === null) delete next[key];
      else next[key] = prior;
    }
  }

  return {
    settings: next,
    previousColorScheme:
      typeof remembered.previousColorScheme === 'string'
        ? remembered.previousColorScheme
        : null,
    previousStatusLine: remembered.previousStatusLine,
    previousTitle: remembered.previousTitle,
  };
};

/** Checks whether Antigravity CLI is present on this machine. */
export const isAntigravityInstalled = async (
  agyDir = getAntigravityConfigDir()
): Promise<boolean> => {
  if (process.env.AGY_CONFIG_DIR?.trim()) return true;
  const dirExists = await fs
    .stat(agyDir)
    .then(s => s.isDirectory())
    .catch(() => false);
  if (dirExists) return true;
  const bin = await which('agy', { nothrow: true });
  return Boolean(bin);
};

export interface AntigravityChange {
  settingsFile: string;
  statuslineFile: string;
  titleFile: string;
  colorSchemeBefore: string | null;
  colorSchemeAfter: string | null;
  statusLineChanged: boolean;
  titleChanged: boolean;
  backupFile: string | null;
  nextState: AntigravityFaceState;
}

/**
 * Applies or reverts the Copilot face on Antigravity CLI's config directory.
 * Writes/removes the statusLine & title `.mjs` scripts and updates
 * `settings.json` with a `.tweakcc-face.bak` copy before modifying it.
 */
export const applyAntigravityFace = async (
  face: FaceId,
  state: FaceState | null,
  agyDir = getAntigravityConfigDir(),
  spinnerVerb = copilotSpinnerVerb()
): Promise<AntigravityChange> => {
  const settingsFile = path.join(agyDir, 'settings.json');
  const statuslineFile = path.join(agyDir, AGY_STATUSLINE_FILENAME);
  const titleFile = path.join(agyDir, AGY_TITLE_FILENAME);

  const { value: settings, existed } = await readJsonObject(settingsFile);
  const transition = nextAntigravitySettings(
    face,
    settings,
    state?.antigravity,
    agyDir
  );

  if (face === 'copilot') {
    await fs.mkdir(agyDir, { recursive: true });
    await fs.writeFile(statuslineFile, antigravityStatuslineScript(), 'utf8');
    await fs.writeFile(titleFile, antigravityTitleScript(spinnerVerb), 'utf8');
  }

  const colorSchemeBefore =
    typeof settings.colorScheme === 'string' ? settings.colorScheme : null;
  const colorSchemeAfter =
    typeof transition.settings.colorScheme === 'string'
      ? transition.settings.colorScheme
      : null;
  const statusLineChanged = !sameJson(
    settings.statusLine ?? null,
    transition.settings.statusLine ?? null
  );
  const titleChanged = !sameJson(
    settings.title ?? null,
    transition.settings.title ?? null
  );

  let backupFile: string | null = null;
  if (
    colorSchemeBefore !== colorSchemeAfter ||
    statusLineChanged ||
    titleChanged
  ) {
    if (existed) {
      backupFile = `${settingsFile}.tweakcc-face.bak`;
      await fs.copyFile(settingsFile, backupFile);
    }
    await fs.mkdir(agyDir, { recursive: true });
    await fs.writeFile(
      settingsFile,
      JSON.stringify(transition.settings, null, 2) + '\n',
      'utf8'
    );
  }

  if (face === 'original') {
    const isStillOurs = (
      val: unknown,
      currentCmd: unknown,
      legacyCmd: unknown
    ) => sameJson(val, currentCmd) || sameJson(val, legacyCmd);
    if (
      !isStillOurs(
        transition.settings.statusLine,
        antigravityStatuslineCommand(agyDir),
        legacyQuotedCommand(agyDir, AGY_STATUSLINE_FILENAME)
      )
    ) {
      await fs.rm(statuslineFile, { force: true });
    }
    if (
      !isStillOurs(
        transition.settings.title,
        antigravityTitleCommand(agyDir),
        legacyQuotedCommand(agyDir, AGY_TITLE_FILENAME)
      )
    ) {
      await fs.rm(titleFile, { force: true });
    }
  }

  const nextState: AntigravityFaceState = {
    face,
    previousColorScheme: transition.previousColorScheme,
    previousStatusLine: transition.previousStatusLine,
    previousTitle: transition.previousTitle,
    updatedAt: new Date().toISOString(),
  };

  return {
    settingsFile,
    statuslineFile,
    titleFile,
    colorSchemeBefore,
    colorSchemeAfter,
    statusLineChanged,
    titleChanged,
    backupFile,
    nextState,
  };
};
