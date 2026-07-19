# ai-coding-strata

> A living profile signature shaped by accumulated AI coding activity.

`ai-coding-strata` turns aggregated AI coding token activity into a standalone
SVG for a GitHub profile. The card exposes a compact total and twelve coarse
monthly strata; raw prompts, conversations, file paths, and exact monthly
counts are not embedded in the SVG.

<!-- ai-coding-strata-preview:start -->
![AI coding strata](./public/card.svg?v=5dea331b0364)
<!-- ai-coding-strata-preview:end -->

## Requirements

- Node.js 20 or newer
- GitHub CLI, installed and authenticated
- ripgrep for the built-in collector

No npm package installation is required for the built-in path.

## Quick start

Fork this repository on GitHub, then clone your fork:

```sh
git clone https://github.com/YOUR_USERNAME/ai-coding-strata.git
cd ai-coding-strata
gh auth login
npm run update
git add README.md public/card.svg public/profile-snippet.md
git commit -m "Update card"
git push
```

The command resolves the authenticated GitHub login, reads the standard local
Claude Code and Codex log directories, and writes `public/card.svg`. Replace
`YOUR_USERNAME` with your GitHub login.

The update also writes cache-busted Markdown for a GitHub profile:

```sh
cat public/profile-snippet.md
```

Copy that line into the profile repository's `README.md`. Repeat the copy after
each card update: the `?v=` value is derived from the SVG content, so changing
it invalidates GitHub's image cache. The generator updates this repository's
marked README preview automatically, but it does not modify a separate profile
repository.

## Usage collection

The current release uses only the built-in local collector and does not install
or execute ccusage or another third-party usage parser:

```sh
npm run collect
npm run generate
```

It reads only the standard local locations under `~/.claude` and `~/.codex`.

## Private data boundary

`data/activity.json` is the only generated aggregate input and is ignored by
Git. `data/activity.example.json` documents its schema.

Collection and rendering run locally. The only network lookup in
`npm run update` resolves the authenticated login through GitHub CLI.

The committed SVG contains:

- the authenticated GitHub login
- a compact token milestone
- twelve quantized activity levels
- a month-level update anchor

It does not contain raw log records or the private aggregate JSON.

To render a manually prepared snapshot instead of collecting local usage:

```sh
cp data/activity.example.json data/activity.json
npm run generate
```

## Development

```sh
npm run check
```

The check command uses only tracked test fixtures, so it also works in a fresh
clone. Card generation remains a separate command because it intentionally
requires the ignored `data/activity.json` file.

The package remains marked `private` to prevent accidental npm publication.
The source is available under the [MIT License](./LICENSE).
