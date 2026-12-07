import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  buildWelcomeExpression,
  writeFaceBypassColor,
  writeFaceUserPointerColor,
  writeFaceWelcome,
} from './faceCopilot';
import { COPILOT_WELCOME_PALETTE } from '../faces';

// Trimmed from the CC 2.1.335 welcome header component (`function iyn`): the
// product-name text, the mascot/text row and the plugin render-hook props.
const WELCOME_2_1_335 =
  'function iyn(t){let o=v(95),{version:x}=_5t(),ee=k?wJ(k):to,io;' +
  'if(o[24]!==N)io=e($o,{fullscreen:N,oneShotsAllowed:d,ultra:K}),o[24]=N,o[27]=io;else io=o[27];' +
  'let Rr;if(o[28]===A)Rr=e(n,{bold:!0,children:"Claude Code"}),o[28]=Rr;else Rr=o[28];' +
  'let so;if(o[29]!==Qo)so=r(n,{children:[Rr," ",r(n,{dimColor:!0,children:["v",Qo]})]}),o[29]=Qo,o[30]=so;else so=o[30];' +
  'let mo;if(o[42]!==io||o[43]!==co)mo=r(g,{flexDirection:"row",gap:2,alignItems:"center",children:[io,co]}),o[42]=io,o[43]=co,o[44]=mo;else mo=o[44];' +
  'const st=!z&&c;let vr;if(o[45]!==mo||o[46]!==st)vr=r(te,{compact:!0,children:[mo,st]}),o[45]=mo;else vr=o[47];' +
  'let re=vr,br,Cr;if(o[48]!==E)br=()=>({requestId:h?"site:welcome":"site:welcome:copy",props:{version:x,model:ee,plan:b,cwd:B,agent:E||null,isLive:h}}),o[54]=br;' +
  'return re}';

// CC 2.1.337 memoizes the hook props in a variable of their own.
const WELCOME_2_1_337 =
  'function kXn(u){let t=v(95),hr;if(t[26]===A)hr=e(o,{bold:!0,children:"Claude Code"}),t[26]=hr;else hr=t[26];' +
  'let io;if(t[40]!==eo||t[41]!==no)io=s(g,{flexDirection:"row",gap:2,alignItems:"center",children:[eo,no]}),t[40]=eo,t[41]=no,t[42]=io;else io=t[42];' +
  'const rt=!q&&c;let Rr;if(t[43]!==io||t[44]!==rt)Rr=s(te,{compact:!0,children:[io,rt]}),t[43]=io,t[44]=rt,t[45]=Rr;else Rr=t[45];' +
  'let Z=Rr;const nt=h?"site:welcome":"site:welcome:copy",it=O||null;let so;' +
  'if(t[46]!==C||t[47]!==B||t[48]!==h||t[49]!==ve||t[50]!==it||t[51]!==E)so={version:E,model:ve,plan:C,cwd:B,agent:it,isLive:h},t[46]=C,t[52]=so;else so=t[52];' +
  'let br;if(t[53]!==nt||t[54]!==so)br={requestId:nt,props:so},t[55]=br;else br=t[55];return Z}';

type Node = { type: string; props: Record<string, unknown> };

/** Evaluates the injected welcome expression with fake JSX factories. */
const renderWelcome = (model: unknown, version = '2.1.335'): Node => {
  const expr = buildWelcomeExpression(COPILOT_WELCOME_PALETTE, {
    jsx: 'jsx',
    jsxs: 'jsxs',
    box: 'Box',
    text: 'Text',
    version: 'ver',
    model: 'model',
  });
  const make = (type: unknown, props: Record<string, unknown>) => ({
    type: String(type),
    props,
  });
  const run = new Function(
    'jsx',
    'jsxs',
    'Box',
    'Text',
    'ver',
    'model',
    `return ${expr};`
  );
  return run(make, make, 'Box', 'Text', version, model) as Node;
};

const textOf = (node: unknown): string => {
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (node && typeof node === 'object' && 'props' in node) {
    const n = node as Node;
    const children = textOf(n.props.children);
    return n.type === 'Box' ? children + '\n' : children;
  }
  return '';
};

describe('writeFaceWelcome', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('replaces the header row with the welcome box on the CC 2.1.335 shape', () => {
    const result = writeFaceWelcome(WELCOME_2_1_335, COPILOT_WELCOME_PALETTE);

    expect(result).not.toBeNull();
    expect(result).not.toContain(
      'mo=r(g,{flexDirection:"row",gap:2,alignItems:"center",children:[io,co]})'
    );
    // The factories, Box, Text, version and model come from the component.
    expect(result).toContain('mo=((J,JS,B,T,ver,model)=>');
    expect(result).toContain('})(e,r,g,n,x,ee),o[42]=io');
    // The rest of the component (hint, render hook) is untouched.
    expect(result).toContain('vr=r(te,{compact:!0,children:[mo,st]})');
    expect(result).toContain('"site:welcome":"site:welcome:copy"');
  });

  it('replaces the header row on the CC 2.1.337 shape', () => {
    const result = writeFaceWelcome(WELCOME_2_1_337, COPILOT_WELCOME_PALETTE)!;
    expect(result).toContain('io=((J,JS,B,T,ver,model)=>');
    expect(result).toContain('})(e,s,g,o,E,ve),t[40]=eo');
    expect(result).toContain('so={version:E,model:ve,plan:C');
    expect(() => new Function(result)).not.toThrow();
  });

  it('emits ASCII only (CC stores the module as Latin-1)', () => {
    const result = writeFaceWelcome(WELCOME_2_1_335, COPILOT_WELCOME_PALETTE)!;
    expect([...result].every(ch => ch.charCodeAt(0) < 0x80)).toBe(true);
    expect(result).toContain('\\u256d\\u2500\\u256e\\u256d');
  });

  it('emits a parseable expression', () => {
    const result = writeFaceWelcome(WELCOME_2_1_335, COPILOT_WELCOME_PALETTE)!;
    expect(() => new Function(result)).not.toThrow();
  });

  it('returns null when the render-hook anchor is missing', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(
      writeFaceWelcome(
        WELCOME_2_1_335.replace('site:welcome', 'site:other'),
        COPILOT_WELCOME_PALETTE
      )
    ).toBeNull();
    spy.mockRestore();
  });

  it('returns null when the header row is missing', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(
      writeFaceWelcome(
        WELCOME_2_1_335.replace('gap:2,alignItems', 'gap:1,alignItems'),
        COPILOT_WELCOME_PALETTE
      )
    ).toBeNull();
    spy.mockRestore();
  });

  it('draws the mascot and "<Model> v<version> uses AI."', () => {
    const text = textOf(renderWelcome('Sonnet 5.5'));
    expect(text).toContain('╭─╮╭─╮');
    expect(text).toContain('╰─╯╰─╯');
    expect(text).toContain('█ ▘▝ █');
    expect(text).toContain(' ▔▔▔▔ ');
    expect(text).toContain('Sonnet v5.5 uses AI.');
    expect(text).toContain('Check for mistakes.');
  });

  it('drops the effort suffix and keeps a context note', () => {
    expect(textOf(renderWelcome('Opus 5.5 with high effort'))).toContain(
      'Opus v5.5 uses AI.'
    );
    expect(textOf(renderWelcome('Opus 5.5 (1M context)'))).toContain(
      'Opus v5.5 (1M context) uses AI.'
    );
  });

  it('falls back to the Claude Code version when no model is known', () => {
    expect(textOf(renderWelcome(undefined))).toContain(
      'Claude Code v2.1.335 uses AI.'
    );
    expect(textOf(renderWelcome(''))).toContain(
      'Claude Code v2.1.335 uses AI.'
    );
  });

  it('shows "Getting started" only on wide terminals', () => {
    vi.stubGlobal('process', {
      ...process,
      stdout: { ...process.stdout, columns: 140 },
    });
    const wide = renderWelcome('Sonnet 5.5');
    const wideText = textOf(wide);
    expect(wideText).toContain('Getting started');
    expect(wideText).not.toContain('/init');
    expect(wideText).toContain('/model — Switch models');
    expect(wide.props.borderStyle).toBe('round');
    expect(wide.props.borderColor).toBe(COPILOT_WELCOME_PALETTE.border);

    vi.stubGlobal('process', {
      ...process,
      stdout: { ...process.stdout, columns: 70 },
    });
    expect(textOf(renderWelcome('Sonnet 5.5'))).not.toContain(
      'Getting started'
    );
  });
});

// From CC 2.1.335's permission-mode table.
const MODES_2_1_335 =
  'acceptEdits:{title:"Accept edits",shortTitle:"Accept",indicator:"accept edits",symbol:zdn,color:"autoAccept",external:"acceptEdits"},' +
  'bypassPermissions:{title:"Bypass Permissions",shortTitle:"Bypass",indicator:"bypass permissions",symbol:zdn,color:"error",external:"bypassPermissions"},' +
  'dontAsk:{title:"Don\'t Ask",shortTitle:"DontAsk",indicator:"don\'t ask",symbol:zdn,color:"error",external:"dontAsk"}';

describe('writeFaceBypassColor', () => {
  it('recolours only the bypassPermissions entry', () => {
    const result = writeFaceBypassColor(MODES_2_1_335, 'autoAccept');
    expect(result).toContain(
      'indicator:"bypass permissions",symbol:zdn,color:"autoAccept",external:"bypassPermissions"'
    );
    // dontAsk keeps the error colour.
    expect(result).toContain(
      'indicator:"don\'t ask",symbol:zdn,color:"error",external:"dontAsk"'
    );
  });

  it('is a no-op when already recoloured', () => {
    const once = writeFaceBypassColor(MODES_2_1_335, 'autoAccept')!;
    expect(writeFaceBypassColor(once, 'autoAccept')).toBe(once);
  });

  it('returns null without the mode entry', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(writeFaceBypassColor('var a=1;', 'autoAccept')).toBeNull();
    spy.mockRestore();
  });
});

// From CC 2.1.335: the prompt row of a user message (`DRo`) and a secondary
// user-text row (`du`).
const USER_PROMPT_2_1_335 =
  'L=e(g,{flexShrink:0,children:p?.selectionHighlight==="off"?e(n,{children:"  "}):r(n,{"aria-label":w?"selected:":"you:",color:w?"suggestion":"inactive",children:[Be.pointer," "]})}),u[23]=p;';
const USER_TEXT_2_1_335 =
  'const B=a?1:0;let K;if(b[5]===A)K=e(n,{"aria-label":"you:",color:"inactive",children:Be.pointer}),b[5]=K;else K=b[5];' +
  'let G;if(b[6]!==L)G=r(n,{children:[K," ",e(n,{color:"text",children:L})]}),b[6]=L,b[7]=G;else G=b[7];';

// From CC 2.1.336: the prompt row lost its "selected:" variant and has the
// plain shape of the text row.
const USER_PROMPT_2_1_336 =
  'if(y[22]===A)M=e(g,{flexShrink:0,children:r(o,{"aria-label":"you:",color:"inactive",children:[je.pointer," "]})}),y[22]=M;else M=y[22];';
const USER_TEXT_2_1_336 =
  'let K;if(k[5]===A)K=e(o,{"aria-label":"you:",color:"inactive",children:je.pointer}),k[5]=K;else K=k[5];';

describe('writeFaceUserPointerColor', () => {
  it('colours both pointers in CC 2.1.336', () => {
    const result = writeFaceUserPointerColor(
      USER_PROMPT_2_1_336 + USER_TEXT_2_1_336,
      '#4184f4'
    );
    expect(result).toContain(
      'r(o,{"aria-label":"you:",color:"#4184f4",children:[je.pointer," "]})'
    );
    expect(result).toContain(
      'e(o,{"aria-label":"you:",color:"#4184f4",children:je.pointer})'
    );
  });

  it('refuses two plain prompt rows', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(
      writeFaceUserPointerColor(
        USER_PROMPT_2_1_336 + USER_PROMPT_2_1_336,
        '#4184f4'
      )
    ).toBeNull();
    spy.mockRestore();
  });

  it('colours both pointers and leaves the selected colour and text alone', () => {
    const result = writeFaceUserPointerColor(
      USER_PROMPT_2_1_335 + USER_TEXT_2_1_335,
      '#4184f4'
    );
    expect(result).toContain(
      '"aria-label":w?"selected:":"you:",color:w?"suggestion":"#4184f4",children:[Be.pointer," "]'
    );
    expect(result).toContain(
      'e(n,{"aria-label":"you:",color:"#4184f4",children:Be.pointer})'
    );
    expect(result).toContain('e(n,{color:"text",children:L})');
  });

  it('works when only the prompt row exists', () => {
    expect(writeFaceUserPointerColor(USER_PROMPT_2_1_335, '#4184f4')).toContain(
      'color:w?"suggestion":"#4184f4"'
    );
  });

  it('fails without the prompt row', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(writeFaceUserPointerColor(USER_TEXT_2_1_335, '#4184f4')).toBeNull();
    spy.mockRestore();
  });

  it('refuses an ambiguous file', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(
      writeFaceUserPointerColor(
        USER_PROMPT_2_1_335 + USER_PROMPT_2_1_335,
        '#4184f4'
      )
    ).toBeNull();
    spy.mockRestore();
  });

  it('is a no-op when already coloured', () => {
    const once = writeFaceUserPointerColor(
      USER_PROMPT_2_1_335 + USER_TEXT_2_1_335,
      '#4184f4'
    )!;
    expect(writeFaceUserPointerColor(once, '#4184f4')).toBe(once);
  });
});
