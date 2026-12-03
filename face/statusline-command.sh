#!/usr/bin/env bash
# Contexto, limites 5h/7d e reset passaram para o mod usage-band (faixa acima do prompt).
input=$(cat)

# extrai o cwd do JSON e descobre a branch git atual
cwd_raw=$(printf '%s' "$input" | sed -n 's/.*"cwd"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')
cwd_path=$(printf '%s' "$cwd_raw" | sed 's|\\\\|/|g; s|\\|/|g')
[ -z "$cwd_path" ] && cwd_path="$PWD"
BRANCH=$(git -C "$cwd_path" rev-parse --abbrev-ref HEAD 2>/dev/null)
export BRANCH

printf '%s' "$input" | node -e "
let d = '';
process.stdin.on('data', c => d += c).on('end', () => {
  let j;
  try { j = JSON.parse(d); } catch(e) { process.stdout.write('parse error'); return; }

  const model = j.model?.display_name || 'unknown';
  const ef = j.effort ?? j.reasoning_effort ?? j.model?.effort;
  let effort = (ef && typeof ef === 'object') ? (ef.level || ef.name || '') : (ef || '');
  if (!effort) {
    try {
      const fs = require('fs'), os = require('os');
      effort = JSON.parse(fs.readFileSync(os.homedir() + '/.claude/settings.json', 'utf8')).effortLevel || '';
    } catch (e) {}
  }

  // tweakcc-face: a face (tweakcc-fixed --face) leaves its colours in
  // face.json; without it, or with the original face, the colours below stay.
  let face = null;
  try {
    const fs = require('fs'), os = require('os'), path = require('path');
    const dir = process.env.TWEAKCC_CONFIG_DIR || path.join(os.homedir(), '.tweakcc');
    face = JSON.parse(fs.readFileSync(path.join(dir, 'face.json'), 'utf8')).statusline || null;
  } catch (e) {}
  const rgb = (h) => {
    const m = /^#([0-9a-f]{6})$/i.exec(h || '');
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return '\x1b[38;2;' + (n >> 16) + ';' + ((n >> 8) & 255) + ';' + (n & 255) + 'm';
  };

  const cyan  = (face && rgb(face.model) && '\x1b[1m' + rgb(face.model)) || '\x1b[0;36m';
  const green = (face && rgb(face.branch)) || '\x1b[0;32m';
  const dim   = (face && rgb(face.dim)) || '\x1b[2m';
  const light = (face && rgb(face.path)) || '\x1b[38;5;250m';
  const reset = '\x1b[0m';

  const cwd = j.cwd || j.workspace?.current_dir || '';
  const branch = (process.env.BRANCH || '').trim();
  const effortStr = effort ? \` \${dim}(\${effort})\${reset}\` : '';
  const branchStr = branch ? \` \${dim}-\${reset} \${green}branch: \${branch}\${reset}\` : '';

  process.stdout.write(
    \`\${cyan}\${model}\${reset}\${effortStr}  \${light}\"\${cwd}\"\${reset}\${branchStr}\`
  );
});
"
