import { describe, expect, it, vi } from 'vitest';

import { writeFaceInputBand } from './faceInputBand';

// Fragments of CC 2.1.336 (after input-box-border), in their original order.
const RULE_PROPS =
  'function GLt(e,r){if(r)return{};return{borderColor:o(e),borderStyle:undefined,borderLeft:!1,borderRight:!1,borderBottom:!0}}';
const COLUMNS =
  'let z$=G$,Hm=z$?.text??"",Qg=yC?Math.max(ZZ,ls-mX):ls-EH,Lu=1;';
const INPUT_ROW =
  'let tze;if(Gr[517]!==sD||Gr[518]!==MX)tze=r(g,{flexDirection:"row",width:"100%",children:[MX,sD]}),Gr[517]=sD,Gr[518]=MX,Gr[519]=tze;else tze=Gr[519];let db=tze;if(yC){let eS;if(Gr[520]!==ls)eS=e(g,{underFloat:"rule",children:e(pv,{width:ls})})}';
const BOTTOM_RULE =
  'im=e(g,{...MP,borderBottom:!1,width:"100%",underFloat:"rule",borderText:Ep});';
const FOOTER =
  'I8t=r(ce,{children:[IX,e(Oxe,{scope:de,transcript:z,turn:H,chrome:_e,exitMessage:$o})]});gme=Iu&&!Tn&&e(g,{tabIndex:0,autoFocus:!0,onKeyDown:vI});';

const FILE = [RULE_PROPS, COLUMNS, INPUT_ROW, BOTTOM_RULE, FOOTER].join('');
const STYLE = { band: 'userMessageBackground', bar: '#a371f7' };

describe('writeFaceInputBand', () => {
  it('draws the band, the bar and the gap above the footer', () => {
    const result = writeFaceInputBand(FILE, STYLE)!;
    // Rules: upper half block above, lower half block below, in the band colour.
    expect(result).toContain(
      'borderColor:e==="bash"?"bashBorder":"userMessageBackground",borderStyle:{top:"\\u2584"'
    );
    expect(result).toContain(
      '{...MP,...(MP.borderStyle&&{borderStyle:{top:"\\u2580"'
    );
    // The input row carries the band and the bar.
    expect(result).toContain(
      'tze=r(g,{flexDirection:"row",width:"100%",backgroundColor:"userMessageBackground",borderStyle:"quote",borderTop:!1,borderRight:!1,borderBottom:!1,borderLeftColor:"#a371f7",paddingLeft:1,children:[MX,sD]})'
    );
    // Two columns fewer for the text, in the default layout only.
    expect(result).toContain('Qg=yC?Math.max(ZZ,ls-mX):ls-EH-2,');
    // An empty row between the band and the footer.
    expect(result).toContain('children:[IX,e(g,{height:1}),e(Oxe,{scope:');
  });

  it('emits ASCII only and parseable code', () => {
    const result = writeFaceInputBand(FILE, STYLE)!;
    expect([...result].every(ch => ch.charCodeAt(0) < 0x80)).toBe(true);
    expect(() => new Function(result)).not.toThrow();
  });

  it('also matches the rule props before input-box-border', () => {
    const result = writeFaceInputBand(
      FILE.replace('borderStyle:undefined', 'borderStyle:"round"'),
      STYLE
    );
    expect(result).not.toBeNull();
    expect(result).not.toContain('"round"');
  });

  it.each([
    ['the rule props', RULE_PROPS],
    ['the bottom rule', BOTTOM_RULE],
    ['the input row', INPUT_ROW],
    ['the input width', COLUMNS],
    ['the footer', FOOTER],
  ])('returns null without %s', (_what, fragment) => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(writeFaceInputBand(FILE.replace(fragment, ''), STYLE)).toBeNull();
    spy.mockRestore();
  });
});
