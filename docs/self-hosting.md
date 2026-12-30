# Self-hosting Cartouche

The web app of Cartouche is a set of static files. The container serves them with nginx, plus a `/health` check.
**The app stores nothing on the server**: there are no accounts, no database and no volume. Diagrams are files on
the user's machine; the choice of the theme is kept in their browser.

## Start the published image

```sh
docker run -d --name cartouche -p 127.0.0.1:8080:8080 --read-only --tmpfs /tmp ghcr.io/gravionlabs/cartouche:latest
```

Open <http://localhost:8080>. The tags are `latest`, `<major>`, `<major>.<minor>` and the full version, for amd64 and
arm64. The published image serves the app under `/`; for another path build it yourself.

## Build it yourself

You need a checkout of this repository and Docker with Compose.

```sh
git clone https://github.com/GravionLabs/cartouche.git
cd cartouche
docker compose up -d
```

Open <http://localhost:8080>. The first start builds the image, which takes a few minutes.

[`compose.yaml`](../compose.yaml) runs the container with a read-only file system, without capabilities, and as a
user without rights. It has no restart policy: after a restart of the machine you start it again with
`docker compose up -d`. `docker compose down` stops and removes it.

| Variable          | Default           | Meaning                                                               |
| ----------------- | ----------------- | --------------------------------------------------------------------- |
| `CARTOUCHE_PORT`  | `8080`            | Port on your machine.                                                 |
| `BASE_HREF`       | `/`               | Path under which the app is reached; used when the image is built.    |
| `CARTOUCHE_IMAGE` | `cartouche:local` | Name of the built image.                                             |

The port is open to your own machine only (`127.0.0.1`). To reach it from elsewhere, put a proxy in front of it.

## Update

```sh
git pull
docker compose build --pull
docker compose up -d
```

`--pull` also takes the current base images, with their security fixes.

## Behind a proxy with another path

The container does neither TLS nor authentication; a reverse proxy does. To serve the app under another path, say
`https://example.org/cartouche/`:

1. Build the image with that path, with a slash at both ends:

   ```sh
   BASE_HREF=/cartouche/ docker compose up -d --build
   ```

2. Let the proxy **remove** the path before it passes a request on: the container serves from `/`. In nginx, the
   slash at the end of `proxy_pass` does that:

   ```nginx
   location = /cartouche { return 301 /cartouche/; }
   location /cartouche/ {
       proxy_pass http://127.0.0.1:8080/;
   }
   ```

Keep using `BASE_HREF` for every later build, for example in a file `.env` next to `compose.yaml`.

Keep the headers that the container sets. If the proxy adds its own `Content-Security-Policy`, the browser applies
both, so it must allow what the app needs:

| Directive | Why |
| :-- | :-- |
| `script-src 'self' 'wasm-unsafe-eval'` | Scripts come from the same origin only. `'wasm-unsafe-eval'` lets the browser compile WebAssembly: the parser that reads [C# files](guide/class-diagrams.md#from-c). It does not allow JavaScript from text; `'unsafe-eval'` is not needed. |
| `connect-src 'self'` | The app fetches the parser from `wasm/` below its own address, once a C# file is opened. Nothing is sent: the code stays in the browser. |
| `style-src 'self' 'unsafe-inline'` | Styles are also set at run time. |

Another server for the static files should send `.wasm` as `application/wasm` and compressed: the parser has 5 MB, and
a fraction of that compressed.

## What is served

| Path          | Answer                                                                       |
| ------------- | ---------------------------------------------------------------------------- |
| `GET /health` | `{"status":"ok"}`; also used by the health check of the image.               |
| a file        | The file of the app; a missing one is a 404.                                  |
| anything else | `index.html`, so that the routes of the app open.                             |

Files with a content hash in their name are cached for a year; the rest is asked for again each time and answered
with `304` while it is unchanged.

## Check the image

`scripts/test-image.sh` builds the image, starts it, checks page, health and headers, and removes it again.
Without Docker it says so and skips.
