// Notes to patch-writers:
//
// - Always use [$\w]+ instead of \w+ to match identifiers (variable/function
//   names): \w does not include $, and the minifier uses $ in identifiers a lot.
//
// - When a regex starts with an identifier, put a boundary in front of it
//   (`,` `;` `}` `{`), never `\b` (which does not treat `$` as a word
//   character). It can turn a 1.5 s search into 30 ms.

export { showDiff, showPositionalDiff } from './patchDiffing';

export interface LocationResult {
  startIndex: number;
  endIndex: number;
  identifiers?: string[];
}

export interface PatchResult {
  id: string;
  name: string;
  applied: boolean;
  failed?: boolean;
  // Returned a patched file but logged an error on the way: one of its
  // sub-patches did not land.
  partial?: boolean;
  details?: string;
}

export interface FacePatch {
  id: string;
  name: string;
  fn: (content: string) => string | null;
}

/**
 * Runs the patches in order, each on the output of the previous one. A patch
 * that returns null failed and leaves the content as it was.
 */
export const runPatches = (
  content: string,
  patches: FacePatch[]
): { content: string; results: PatchResult[] } => {
  const results: PatchResult[] = [];
  for (const patch of patches) {
    const errors: string[] = [];
    const consoleError = console.error;
    console.error = (...args: unknown[]) => {
      errors.push(args.map(String).join(' '));
      consoleError(...args);
    };
    let result: string | null;
    try {
      result = patch.fn(content);
    } finally {
      console.error = consoleError;
    }
    const failed = result === null;
    const applied = !failed && result !== content;
    const partial = !failed && errors.length > 0;
    if (result !== null) content = result;
    results.push({
      id: patch.id,
      name: patch.name,
      applied,
      failed,
      ...(partial && {
        partial,
        details: `partially applied (${errors[0].replace(/^patch: [^:]+: /, '')})`,
      }),
    });
  }
  return { content, results };
};
