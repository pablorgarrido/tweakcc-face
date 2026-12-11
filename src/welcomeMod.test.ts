import { describe, expect, it } from 'vitest';

import {
  WELCOME_MOD_MARKETPLACE,
  WELCOME_MOD_NAME,
  welcomeModFiles,
} from './welcomeMod';

describe('welcome mod', () => {
  const files = welcomeModFiles();

  it('lists the mod in its marketplace by a relative path', () => {
    const market = JSON.parse(files['.claude-plugin/marketplace.json']);
    expect(market.name).toBe(WELCOME_MOD_MARKETPLACE);
    expect(market.plugins).toEqual([
      { name: WELCOME_MOD_NAME, source: `./${WELCOME_MOD_NAME}` },
    ]);
  });

  it('names its hooks module, which answers the Welcome site', () => {
    const hooks = JSON.parse(files[`${WELCOME_MOD_NAME}/hooks/hooks.json`]);
    expect(hooks.modules).toEqual(['./register.tsx']);
    const plugin = JSON.parse(
      files[`${WELCOME_MOD_NAME}/.claude-plugin/plugin.json`]
    );
    expect(plugin.name).toBe(WELCOME_MOD_NAME);
    expect(files[`${WELCOME_MOD_NAME}/hooks/register.tsx`]).toContain(
      "component: 'Welcome'"
    );
    expect(files[`${WELCOME_MOD_NAME}/hooks/register.tsx`]).toContain(
      'Getting started'
    );
  });
});
