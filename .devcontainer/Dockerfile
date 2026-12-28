# The development image: what the jobs of the gate in CI have, so that scripts/verify.sh passes here as it does there.
# The Node.js version is that of .nvmrc: raise both together.
FROM mcr.microsoft.com/devcontainers/javascript-node:5-26-trixie

# A VS Code without a screen, for the tests of the extension: xvfb and the libraries of Electron.
# The browsers of the tests and their libraries come with post-create.sh, at the version of the lockfile.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        xvfb xauth libasound2t64 libnss3 libatk-bridge2.0-0 libgtk-3-0 libgbm1 libxkbfile1 \
        libsecret-1-0 libxss1 libdrm2 \
    && rm -rf /var/lib/apt/lists/*

# pnpm at the version `packageManager` of package.json names. --force: the base image already has a pnpm.
COPY package.json /tmp/package.json
RUN npm install -g --force "$(node -p 'require("/tmp/package.json").packageManager')" \
    && rm /tmp/package.json
