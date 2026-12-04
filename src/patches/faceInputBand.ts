// Please see the note about writing patches in ./index
//
// The Copilot-style prompt input: instead of the rule above and below the
// input, a band one row taller than the input (half a row above, half below),
// a purple bar on its left and an empty row between the band and the footer
// (the status line and the hints).
//
// Runs after `input-box-border`, which blanks the rules this patch redraws.

import { escapeNonAscii } from '../utils';
import { showDiff } from './index';

export interface FaceInputBandStyle {
  /** Theme key (or colour) of the band. */
  band: string;
  /** Colour of the bar on the band's left. */
  bar: string;
}

const borderOf = (ch: string) =>
  `{top:"${ch}",topLeft:"${ch}",topRight:"${ch}",bottom:"${ch}",bottomLeft:"${ch}",bottomRight:"${ch}",left:" ",right:" "}`;

// The props every input rule spreads (CC >= 2.1.186):
//   function GLt(e,r){if(r)return{};return{borderColor:o(e),borderStyle:"round",
//     borderLeft:!1,borderRight:!1,borderBottom:!0}}
// (`borderStyle:undefined` once input-box-border has run.)
const RULE_PROPS =
  /\{borderColor:([$\w]+)\(([$\w]+)\),borderStyle:(?:"round"|undefined),borderLeft:!1,borderRight:!1,borderBottom:!0\}/;

// The rule under the input: `e(g,{...MP,borderBottom:!1,width:"100%",
// underFloat:"rule",borderText:Ep})`. It draws its top edge, so it needs the
// lower half block instead of the upper one.
const BOTTOM_RULE =
  /\{\.\.\.([$\w]+),borderBottom:!1,width:"100%",underFloat:"rule",borderText:/;

// The input row (chevron + text input), followed by the vim-mode branch:
//   tze=r(g,{flexDirection:"row",width:"100%",children:[MX,sD]}),…;let db=tze;
//   if(yC){let eS;if(Gr[520]!==ls)eS=e(g,{underFloat:"rule",…
const INPUT_ROW =
  /(=[$\w]+\([$\w]+,\{flexDirection:"row",width:"100%",)(children:\[[$\w]+,[$\w]+\]\}\)[^;]*;else [$\w]+=[$\w]+\[\d+\];let [$\w]+=[$\w]+;if\([$\w]+\)\{let [$\w]+;if\([$\w]+\[\d+\]!==[$\w]+\)[$\w]+=[$\w]+\([$\w]+,\{underFloat:"rule")/;

// The width the text input wraps at: `Qg=yC?Math.max(ZZ,ls-mX):ls-EH`. The bar
// and the space after it take two more columns.
const INPUT_COLUMNS =
  /(=[$\w]+\?Math\.max\([$\w]+,([$\w]+)-[$\w]+\):\2-[$\w]+)(,)/;

// The footer under the input, in a fragment after the spacer `IX`:
//   I8t=r(ce,{children:[IX,e(Oxe,{scope:de,transcript:z,turn:H,chrome:_e,exitMessage:…
const FOOTER =
  /(=[$\w]+\([$\w]+,\{children:\[[$\w]+,)(([$\w]+)\([$\w]+,\{scope:[$\w]+,transcript:[$\w]+,turn:[$\w]+,chrome:[$\w]+,exitMessage:)/;
// Box, from the focus catcher drawn right after the footer.
const FOCUS_BOX = /[$\w]+\(([$\w]+),\{tabIndex:0,autoFocus:!0,/;

type Edit = { start: number; end: number; text: string };

export const writeFaceInputBand = (
  file: string,
  style: FaceInputBandStyle
): string | null => {
  const edits: Edit[] = [];
  const fail = (what: string) => {
    console.error(`patch: faceInputBand: failed to find ${what}`);
    return null;
  };

  const rule = file.match(RULE_PROPS);
  if (!rule || rule.index === undefined) return fail('the input rule props');
  const [, , modeVar] = rule;
  edits.push({
    start: rule.index,
    end: rule.index + rule[0].length,
    text:
      `{borderColor:${modeVar}==="bash"?"bashBorder":${JSON.stringify(style.band)},` +
      `borderStyle:${borderOf('▄')},borderLeft:!1,borderRight:!1,borderBottom:!0}`,
  });

  const bottom = file.match(BOTTOM_RULE);
  if (!bottom || bottom.index === undefined)
    return fail('the rule under the input');
  const propsVar = bottom[1];
  // Only where there is a rule at all: in lean mode the props are `{}`.
  edits.push({
    start: bottom.index,
    end: bottom.index + `{...${propsVar},`.length,
    text: `{...${propsVar},...(${propsVar}.borderStyle&&{borderStyle:${borderOf('▀')}}),`,
  });

  const row = file.match(INPUT_ROW);
  if (!row || row.index === undefined) return fail('the input row');
  const rowAt = row.index + row[1].length;
  edits.push({
    start: rowAt,
    end: rowAt,
    text:
      `backgroundColor:${JSON.stringify(style.band)},borderStyle:"quote",` +
      `borderTop:!1,borderRight:!1,borderBottom:!1,` +
      `borderLeftColor:${JSON.stringify(style.bar)},paddingLeft:1,`,
  });

  const cols = file.match(INPUT_COLUMNS);
  if (!cols || cols.index === undefined) return fail('the input width');
  const colsAt = cols.index + cols[1].length;
  edits.push({ start: colsAt, end: colsAt, text: '-2' });

  const footer = file.match(FOOTER);
  if (!footer || footer.index === undefined) return fail('the footer');
  const jsx = footer[3];
  const box = file.slice(footer.index, footer.index + 6000).match(FOCUS_BOX);
  if (!box) return fail('the Box component near the footer');
  const footerAt = footer.index + footer[1].length;
  edits.push({
    start: footerAt,
    end: footerAt,
    text: `${jsx}(${box[1]},{height:1}),`,
  });

  let newFile = file;
  for (const e of edits.sort((a, b) => b.start - a.start)) {
    const text = escapeNonAscii(e.text);
    const next = newFile.slice(0, e.start) + text + newFile.slice(e.end);
    showDiff(newFile, next, text, e.start, e.start + text.length);
    newFile = next;
  }
  return newFile;
};
