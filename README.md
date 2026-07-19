# ai-coding-strata

> A living profile signature shaped by accumulated AI coding activity.

`ai-coding-strata` turns aggregated AI coding token activity into a standalone
SVG for a GitHub profile. The card exposes a compact total and twelve coarse
monthly strata; raw prompts, conversations, file paths, and exact monthly
counts are not embedded in the SVG.

The same landscape changes with Korea's four seasons. The update date selects
one seasonal palette, the color deepens through four phases within the month,
and the public coarse model deterministically places a few restrained glints.

<!-- ai-coding-strata-preview:start -->
![AI coding strata](./public/card-65367b0e52da.svg)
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
git add README.md public/card*.svg public/profile-snippet.md
git commit -m "Update card"
git push
```

The command resolves the authenticated GitHub login, reads the standard local
Claude Code and Codex log directories, and writes both `public/card.svg` and a
content-addressed `public/card-<hash>.svg`. Replace `YOUR_USERNAME` with your
GitHub login.

The update also writes content-addressed Markdown for a GitHub profile:

```sh
cat public/profile-snippet.md
```

Copy that line into the profile repository's `README.md`. Repeat the copy after
each card update. The generated filename is derived from the SVG content, so a
changed card uses a new URL instead of relying on a query string that an image
cache may ignore. Older content-addressed cards remain in the repository so a
separate profile README keeps working until its snippet is updated. The
generator updates this repository's marked README preview automatically, but it
does not modify a separate profile repository.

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
- a month-level rolling-window anchor
- a day-level update date used for the Korea-season color phase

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
