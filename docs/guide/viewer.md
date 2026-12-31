# The viewer

The viewer shows a diagram read-only on a web page, with zoom, pan and selection. It is the custom element
`<cartouche-diagram>`, needs no framework and is part of `@gravionlabs/cartouche`.
[Try it in the demo](https://gravionlabs.github.io/cartouche/viewer-demo/).

```sh
npm install @gravionlabs/cartouche
```

The [README of the package](../../packages/cartouche/README.md#viewer) lists all attributes, properties, methods,
events, CSS properties and parts.

## A page with a bundler

Three files in the folder of the project. `shop.uml.yaml` is your diagram, for example
[this one](../../samples/shop-domain.uml.yaml). `index.html` has the element:

```html
<!doctype html>
<meta charset="utf-8" />
<title>Shop</title>
<cartouche-diagram src="shop.uml.yaml"></cartouche-diagram>
<script type="module" src="bundle.js"></script>
```

`main.js` defines it:

```js
import { defineCartoucheDiagram } from '@gravionlabs/cartouche/viewer';

defineCartoucheDiagram();
```

Any bundler that reads the `exports` of a package works. With esbuild:

```sh
npm install --save-dev esbuild
npx esbuild main.js --bundle --format=esm --outfile=bundle.js
```

Serve the folder with a web server and open `index.html`; a page opened as a file cannot load `src`.

## Load a diagram

`src` is the address of a diagram file, `source` its text, which wins over `src`. A `fetcher` loads `src` in your
own way, for example with a token; set it before the file is loaded:

```js
const diagram = document.querySelector('cartouche-diagram');
diagram.fetcher = async (url, signal) => {
  const response = await fetch(url, { signal, headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw Object.assign(new Error(response.statusText), { status: response.status });
  return response.text();
};
diagram.src = '/diagrams/shop.uml.yaml';
// Or without a file:
diagram.source = 'kind: class-diagram\nversion: 1\nname: Shop\n';
```

## Listen to the element

`load` and `error` stay on the element, like those of an image; `select` also bubbles.

```js
diagram.addEventListener('load', ({ detail }) => console.log('drawn', detail.kind));
diagram.addEventListener('error', ({ detail }) => console.log(detail.reason, detail.message));
diagram.addEventListener('select', ({ detail }) => console.log(detail.selection?.id ?? 'nothing'));
```

## Theme and colors

`theme` is `light`, `dark` or `auto`, the default, which follows the system of the reader. The CSS properties
`--cartouche-*` set the colors:

```html
<cartouche-diagram src="shop.uml.yaml" theme="dark"></cartouche-diagram>
<style>
  cartouche-diagram {
    height: 480px;
    --cartouche-primary: #b4235a;
    --cartouche-selection: #b4235a;
  }
</style>
```

## Angular

`@gravionlabs/cartouche/viewer/angular` is the element as a standalone component for Angular 22. It loads `src` with
the `HttpClient` of the app, so put `shop.uml.yaml` into `public/`.

```ts
import { provideHttpClient } from '@angular/common/http';
import { Component } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { CartoucheDiagram, provideCartoucheViewer } from '@gravionlabs/cartouche/viewer/angular';

@Component({
  selector: 'app-root',
  imports: [CartoucheDiagram],
  template: `<cartouche-diagram src="shop.uml.yaml" (selected)="picked = $event.selection?.id" />
    <p>Picked: {{ picked }}</p>`,
})
class App {
  picked?: string;
}

void bootstrapApplication(App, {
  providers: [provideHttpClient(), provideCartoucheViewer({ theme: 'auto' })],
});
```

The outputs are `loaded`, `failed` and `selected`.
