import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assemble, PIECES } from '../scripts/assemble.mjs';

describe('assemble', () => {
  let repo: string;
  const build = (piece: keyof typeof PIECES) => {
    mkdirSync(join(repo, PIECES[piece]), { recursive: true });
    writeFileSync(join(repo, PIECES[piece], 'index.html'), piece);
  };

  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), 'pages-'));
  });
  afterEach(() => rmSync(repo, { recursive: true }));

  it('puts the web app below app/', () => {
    build('site');
    build('app');
    const out = assemble(repo, join(repo, 'out'));
    expect(existsSync(join(out, 'index.html'))).toBe(true);
    expect(existsSync(join(out, 'app/index.html'))).toBe(true);
  });

  it.each(['site', 'app'] as const)('fails when the %s is the only one built', (built) => {
    build(built);
    const missing = built === 'site' ? 'app' : 'site';
    expect(() => assemble(repo, join(repo, 'out'))).toThrow(`The ${missing} is not built`);
    expect(existsSync(join(repo, 'out'))).toBe(false);
  });
});
