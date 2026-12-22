// The entries `/viewer` and `/viewer/angular` of the packed package, in an empty project: without Angular,
// and then with it, built as an app that also renders on a server.

import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installPacked, packageDir } from './pack';

let project: string;
let installed: string;

beforeAll(() => {
  project = mkdtempSync(join(tmpdir(), 'cartouche-viewer-'));
  installed = installPacked(project);
  writeFileSync(join(project, 'package.json'), '{ "name": "consumer", "type": "module" }\n');
});

afterAll(() => {
  if (project) rmSync(project, { recursive: true, force: true });
});

const node = (args: string[]) =>
  execFileSync(process.execPath, args, {
    cwd: project,
    encoding: 'utf8',
    stdio: 'pipe',
    env: { ...process.env, NG_CLI_ANALYTICS: 'false', CI: '1' },
  });

function write(file: string, text: string): void {
  mkdirSync(dirname(join(project, file)), { recursive: true });
  writeFileSync(join(project, file), text);
}

describe('the packed package without Angular', () => {
  it('has Angular only as an optional peer dependency', () => {
    const manifest = JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8')) as Record<
      string,
      Record<string, unknown>
    >;
    const angular = ['@angular/common', '@angular/core'];

    expect(Object.keys(manifest['peerDependencies']!)).toEqual(angular);
    expect(manifest['peerDependenciesMeta']).toEqual(
      Object.fromEntries(angular.map((name) => [name, { optional: true }])),
    );
    expect(Object.keys(manifest['dependencies']!).filter((n) => n.includes('angular'))).toEqual([]);
    expect(existsSync(join(project, 'node_modules', '@angular'))).toBe(false);
  });

  it('imports the functions and the element without a DOM', () => {
    write(
      'check.mjs',
      `import { openDocument, kindRegistry } from '@gravionlabs/cartouche';
import { defineCartoucheDiagram } from '@gravionlabs/cartouche/viewer';
defineCartoucheDiagram();
console.log(openDocument('kind: class-diagram\\nversion: 1\\nname: A\\n', kindRegistry).kind.id);
`,
    );

    expect(node(['check.mjs'])).toBe('class-diagram\n');
  });
});

describe('the packed package in an Angular project', () => {
  /** What the project has of its own, taken from the workspace's install. */
  const OWN = [
    '@angular/build',
    '@angular/cli',
    '@angular/common',
    '@angular/compiler',
    '@angular/compiler-cli',
    '@angular/core',
    '@angular/platform-browser',
    '@angular/platform-server',
    '@angular/ssr',
    'rxjs',
    'tslib',
    'typescript',
  ];

  beforeAll(() => {
    for (const name of OWN) {
      const link = join(project, 'node_modules', name);
      mkdirSync(dirname(link), { recursive: true });
      symlinkSync(join(packageDir, 'node_modules', name), link, 'junction');
    }
    write(
      'angular.json',
      JSON.stringify({
        version: 1,
        cli: { analytics: false },
        projects: {
          app: {
            projectType: 'application',
            root: '',
            sourceRoot: 'src',
            architect: {
              build: {
                builder: '@angular/build:application',
                options: {
                  browser: 'src/main.ts',
                  server: 'src/main.server.ts',
                  prerender: true,
                  index: 'src/index.html',
                  tsConfig: 'tsconfig.json',
                  outputPath: 'out',
                },
              },
            },
          },
        },
      }),
    );
    write(
      'tsconfig.json',
      JSON.stringify({
        compilerOptions: {
          strict: true,
          skipLibCheck: false,
          target: 'ES2022',
          module: 'preserve',
          moduleResolution: 'bundler',
          experimentalDecorators: true,
          lib: ['ES2022', 'DOM'],
          types: [],
        },
        angularCompilerOptions: { strictTemplates: true },
        files: ['src/main.ts', 'src/main.server.ts'],
      }),
    );
    write('src/index.html', '<!doctype html><html><body><app-root></app-root></body></html>\n');
    write(
      'src/app.ts',
      `import { Component } from '@angular/core';
import {
  CartoucheDiagram,
  type DiagramLoadDetail,
  type DiagramSelectDetail,
  type ViewerError,
} from '@gravionlabs/cartouche/viewer/angular';

@Component({
  selector: 'app-root',
  imports: [CartoucheDiagram],
  template: \`
    <cartouche-diagram
      [src]="'shop.uml.yaml'"
      theme="light"
      [selection]="null"
      (loaded)="loaded($event)"
      (failed)="failed($event)"
      (selected)="selected($event)"
    />
    <cartouche-diagram src="static.uml.yaml" />
    <cartouche-diagram [source]="source" />
  \`,
})
export class App {
  readonly source = 'kind: class-diagram\\nversion: 1\\nname: Shop\\n';
  loaded(detail: DiagramLoadDetail) {
    console.log(detail.kind);
  }
  failed(error: ViewerError) {
    console.log(error.status);
  }
  selected(detail: DiagramSelectDetail) {
    console.log(detail.selection?.id);
  }
}
`,
    );
    write(
      'src/main.ts',
      `import { provideHttpClient } from '@angular/common/http';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideCartoucheViewer } from '@gravionlabs/cartouche/viewer/angular';
import { App } from './app';

void bootstrapApplication(App, {
  providers: [provideHttpClient(), provideCartoucheViewer({ theme: 'dark' })],
});
`,
    );
    write(
      'src/main.server.ts',
      `import { provideHttpClient } from '@angular/common/http';
import { bootstrapApplication, type BootstrapContext } from '@angular/platform-browser';
import { provideServerRendering } from '@angular/platform-server';
import { provideCartoucheViewer } from '@gravionlabs/cartouche/viewer/angular';
import { App } from './app';

export default (context: BootstrapContext) =>
  bootstrapApplication(
    App,
    { providers: [provideServerRendering(), provideHttpClient(), provideCartoucheViewer()] },
    context,
  );
`,
    );
  });

  it('builds, and renders on the server', () => {
    node([join('node_modules', '@angular', 'cli', 'bin', 'ng.js'), 'build']);

    const out = join(project, 'out', 'browser');
    const page = readFileSync(join(out, 'index.html'), 'utf8');
    expect(page.match(/<cartouche-diagram/g)).toHaveLength(3);
    expect(page).not.toContain('src="static.uml.yaml"');
    // The build linked the partial declarations: nothing is left to compile in the browser.
    const scripts = readdirSync(out).filter((file) => file.endsWith('.js'));
    const code = scripts.map((file) => readFileSync(join(out, file), 'utf8')).join('');
    expect(code).toContain('cartouche-diagram');
    expect(code).not.toContain('ɵɵngDeclare');
  }, 180_000);
});
