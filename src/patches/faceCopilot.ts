// Please see the note about writing patches in ./index
//
// The visual patches behind the "Copilot" face (tweakcc-face). They change only
// what is drawn: the startup header, the colour of the user-message pointer and
// the colour of the "bypass permissions" mode indicator. Colours that a theme
// can carry live in a native Claude Code custom theme instead (see ../faces.ts),
// so they are not patched here.

import { escapeNonAscii } from '../utils';
import { showDiff } from './index';

/** Colours the welcome box is drawn with (any colour CC's Text accepts). */
export interface FaceWelcomePalette {
  blue: string;
  purple: string;
  green: string;
  gray: string;
  white: string;
  border: string;
}

// The welcome header component builds its default render and then hands it to
// the plugin render hook as the "Welcome" site. The props object of that hook
// names the version and the model display string, so it is the anchor that
// tells us which identifiers carry them.
//   <= 2.1.336: {requestId:h?"site:welcome":"site:welcome:copy",props:{version:x,model:X,...
//   2.1.337:    nt=h?"site:welcome":"site:welcome:copy",it=O||null;...so={version:E,model:ve,...
// No brace may sit in between, so the match cannot run into other code.
const WELCOME_SITE =
  /[$\w]+\?"site:welcome":"site:welcome:copy"[^{}]{0,400}?\{version:([$\w]+),model:([$\w]+),/;

// The row holding the mascot and the "Claude Code vX / model / cwd" column:
//   mo=r(g,{flexDirection:"row",gap:2,alignItems:"center",children:[io,co]})
const HEADER_ROW =
  /([$\w]+)=([$\w]+)\(([$\w]+),\{flexDirection:"row",gap:2,alignItems:"center",children:\[[$\w]+,[$\w]+\]\}\)/g;

// The bold product name inside the same component gives the single-child JSX
// factory and the Text component: `e(n,{bold:!0,children:"Claude Code"})`.
const PRODUCT_NAME = /([$\w]+)\(([$\w]+),\{bold:!0,children:"Claude Code"\}\)/g;

// How far before the hook anchor the header row may sit. The component is one
// function of ~6 KB; the row is ~3 KB before the anchor in CC 2.1.335.
const SEARCH_WINDOW = 8000;

const lastMatchBefore = (re: RegExp, text: string): RegExpExecArray | null => {
  re.lastIndex = 0;
  let last: RegExpExecArray | null = null;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) last = m;
  return last;
};

/**
 * Builds the expression that renders the Copilot-style welcome box. It is an
 * immediately-invoked arrow so it needs nothing at module scope: the JSX
 * factories, Box, Text, version and model are passed in from the call site.
 *
 * Exported for tests.
 */
export const buildWelcomeExpression = (
  palette: FaceWelcomePalette,
  args: {
    jsx: string;
    jsxs: string;
    box: string;
    text: string;
    version: string;
    model: string;
  }
): string => {
  const P = JSON.stringify(palette);
  // Non-ASCII only appears inside string literals, so escaping it to \uXXXX
  // keeps the module ASCII (CC stores it as Latin-1) without changing meaning.
  const body =
    // The comment is the marker that tells the backup guard this binary is
    // patched (see ../patchMarkers.ts).
    `((J,JS,B,T,ver,model)=>{/*__tweakcc face*/const P=${P};` +
    // "Sonnet 5.5 with high effort" -> "Sonnet 5.5" -> "Sonnet v5.5".
    `let m=typeof model==="string"?model.replace(/ with [\\w-]+ effort$/,"").trim():"",head;` +
    `if(m){const k=m.match(/^(.*?\\D)\\s+(\\d+(?:\\.\\d+)*)(.*)$/);head=k?k[1]+" v"+k[2]+k[3]:m}` +
    // No model at render time: say so with the product instead of inventing one.
    `else head="Claude Code v"+ver;` +
    `const cols=(typeof process!=="undefined"&&process.stdout&&process.stdout.columns)||80;` +
    `const mascot=JS(B,{flexDirection:"column",flexShrink:0,children:[` +
    // Each eye is a box 2 cells wide and 1 row tall: the box-drawing corners
    // run from the middle of one cell/row to the middle of the next.
    `J(T,{color:P.blue,children:"╭─╮╭─╮"}),` +
    `J(T,{color:P.blue,children:"╰─╯╰─╯"}),` +
    `JS(T,{children:[J(T,{color:P.purple,children:"█"})," ",J(T,{color:P.green,children:"▘▝"})," ",J(T,{color:P.purple,children:"█"})]}),` +
    `J(T,{color:P.purple,children:" ▔▔▔▔ "})]});` +
    `const info=JS(B,{flexDirection:"column",flexShrink:0,children:[` +
    `J(T,{color:P.gray,children:head+" uses AI."}),` +
    `J(T,{color:P.gray,children:"Check for mistakes."})]});` +
    `const kids=[mascot,info];` +
    `if(cols>=100)kids.push(JS(B,{flexDirection:"column",borderStyle:"single",borderColor:P.border,borderTop:!1,borderRight:!1,borderBottom:!1,marginLeft:1,paddingLeft:2,children:[` +
    `J(T,{color:P.blue,bold:!0,children:"Getting started"}),` +
    `J(T,{color:P.gray,children:"Ask a question or describe a task to get going"}),` +
    `JS(T,{color:P.gray,children:[J(T,{color:P.white,children:"/model"})," — Switch models"]})]}));` +
    `return JS(B,{borderStyle:"round",borderColor:P.border,paddingX:2,paddingY:1,flexDirection:"row",gap:2,alignItems:"center",children:kids})})` +
    `(${args.jsx},${args.jsxs},${args.box},${args.text},${args.version},${args.model})`;
  return escapeNonAscii(body);
};

/**
 * Replaces the startup header (Clawd + "Claude Code vX" + model + cwd) with a
 * Copilot-style welcome box: block mascot, "<Model> v<version> uses AI.",
 * "Check for mistakes." and a "Getting started" column. The hint line CC
 * renders under the header and the plugin render hook stay untouched.
 */
export const writeFaceWelcome = (
  file: string,
  palette: FaceWelcomePalette
): string | null => {
  const site = file.match(WELCOME_SITE);
  if (!site || site.index === undefined) {
    console.error('patch: faceWelcome: failed to find the welcome render site');
    return null;
  }
  const [, versionVar, modelVar] = site;

  const windowStart = Math.max(0, site.index - SEARCH_WINDOW);
  const window = file.slice(windowStart, site.index);

  const row = lastMatchBefore(HEADER_ROW, window);
  if (!row) {
    console.error('patch: faceWelcome: failed to find the header row');
    return null;
  }
  const product = lastMatchBefore(PRODUCT_NAME, window);
  if (!product) {
    console.error('patch: faceWelcome: failed to find the product-name text');
    return null;
  }
  const [, rowVar, jsxsFn, boxComp] = row;
  const [, jsxFn, textComp] = product;

  const expression = buildWelcomeExpression(palette, {
    jsx: jsxFn,
    jsxs: jsxsFn,
    box: boxComp,
    text: textComp,
    version: versionVar,
    model: modelVar,
  });

  const startIndex = windowStart + row.index;
  const endIndex = startIndex + row[0].length;
  const replacement = `${rowVar}=${expression}`;
  const newFile =
    file.slice(0, startIndex) + replacement + file.slice(endIndex);
  showDiff(file, newFile, replacement, startIndex, endIndex);
  return newFile;
};

// `bypassPermissions:{title:"Bypass Permissions",…,indicator:"bypass permissions",symbol:X,color:"error",…}`
const BYPASS_MODE_COLOR =
  /(bypassPermissions:\{[^{}]*?indicator:"bypass permissions"[^{}]*?color:)"([\w]+)"/;

/**
 * Recolours the "bypass permissions on" mode indicator. CC draws it with the
 * `error` theme colour; recolouring `error` itself would turn every error
 * purple, so the mode points at another theme key instead.
 */
export const writeFaceBypassColor = (
  file: string,
  themeKey: string
): string | null => {
  const match = file.match(BYPASS_MODE_COLOR);
  if (!match || match.index === undefined) {
    console.error(
      'patch: faceBypassColor: failed to find the bypassPermissions mode entry'
    );
    return null;
  }
  if (match[2] === themeKey) return file;
  const replacement = `${match[1]}${JSON.stringify(themeKey)}`;
  const startIndex = match.index;
  const endIndex = startIndex + match[0].length;
  const newFile =
    file.slice(0, startIndex) + replacement + file.slice(endIndex);
  showDiff(file, newFile, replacement, startIndex, endIndex);
  return newFile;
};

// The prompt row of a user message (CC 2.1.335, `DRo`):
//   r(n,{"aria-label":w?"selected:":"you:",color:w?"suggestion":"inactive",children:[Be.pointer," "]})
const USER_POINTER_PROMPT =
  /("aria-label":([$\w]+)\?"selected:":"you:",color:\2\?"suggestion":)"([^"]+)"/g;

// A secondary user-text row (CC 2.1.335, `du`):
//   e(n,{"aria-label":"you:",color:"inactive",children:Be.pointer})
// From CC 2.1.336 the prompt row has this plain shape too (no "selected:"
// variant), told apart by its children: [je.pointer," "].
const USER_POINTER_PLAIN = /("aria-label":"you:",color:)"([^"]+)"/g;
const PROMPT_ROW_CHILDREN = /^,children:\[[$\w]+\.pointer," "\]/;

/**
 * Colours the "❯" in front of the user's messages in the transcript (CC draws
 * it in the dim `inactive` grey; a selected message keeps `suggestion`). The
 * band behind the message is the theme's `userMessageBackground`, which the
 * face's theme sets.
 */
export const writeFaceUserPointerColor = (
  file: string,
  color: string
): string | null => {
  const prompt = [...file.matchAll(USER_POINTER_PROMPT)];
  const plain = [...file.matchAll(USER_POINTER_PLAIN)];
  const plainPromptRows = plain.filter(m =>
    PROMPT_ROW_CHILDREN.test(file.slice(m.index! + m[0].length))
  );
  if (
    prompt.length + plainPromptRows.length > 1 ||
    plain.length - plainPromptRows.length > 1
  ) {
    console.error(
      `patch: faceUserPointerColor: expected one prompt pointer and at most one text pointer, found ${prompt.length + plainPromptRows.length} and ${plain.length - plainPromptRows.length}`
    );
    return null;
  }
  if (prompt.length + plainPromptRows.length === 0) {
    console.error(
      'patch: faceUserPointerColor: failed to find the user prompt pointer'
    );
    return null;
  }

  const edits = [
    ...prompt.map(m => ({ m, keep: m[1], old: m[3] })),
    ...plain.map(m => ({ m, keep: m[1], old: m[2] })),
  ]
    .filter(e => e.old !== color)
    .sort((a, b) => b.m.index! - a.m.index!);

  let newFile = file;
  for (const { m, keep } of edits) {
    const replacement = `${keep}${JSON.stringify(color)}`;
    const startIndex = m.index!;
    const endIndex = startIndex + m[0].length;
    const next =
      newFile.slice(0, startIndex) + replacement + newFile.slice(endIndex);
    showDiff(newFile, next, replacement, startIndex, endIndex);
    newFile = next;
  }
  return newFile;
};
