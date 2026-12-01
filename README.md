<p align="center">
  <img src=".github/logo.png" alt="" width="128" />
</p>

<h1 align="center">misty-registry</h1>

<p align="center">
  <a href="https://mistysys.com">Website</a> ·
  <a href="https://mistysys.com/docs/registry/how-it-works">Docs</a> ·
  <a href="https://discord.gg/B5WgSw6uX">Discord</a> ·
  <a href="https://github.com/misty-org/misty-sdk">SDK</a>
</p>

Everything Misty can add, as shown in its Explore page: open-source apps, engines, speech, text and picture
models, command-line tools, and the skills, plugins and MCP servers it lists. It works like Homebrew's: entries
land by reviewed pull request, and on each merge CI builds the index, signs it (Ed25519) and publishes it to
`registry.mistysys.com`, where Misty checks the signature before using it. The repository holds no app and no
binary; each entry pins a maker's own release by its checksum.

## Add an app

Open a pull request with `apps/<id>.json`, then check it:

```bash
npm install
npm run refresh <id>   # pin the maker's latest release
npm run check          # validate the registry
```

An app is listed once a maintainer has seen agents use it on every engine. [Add an app](https://mistysys.com/docs/registry/add-an-app)
covers every field, categories, integrations and the review.

## Docs

- [How the registry works](https://mistysys.com/docs/registry/how-it-works): the index, its shards and blobs,
  and how it reaches people.
- [Other entries](https://mistysys.com/docs/registry/other-entries): MCP servers, skill sources, models,
  engines and tools.
- [Maintaining the registry](https://mistysys.com/docs/registry/maintaining): builds, publishing and the
  signing key.

## License

[AGPL-3.0-or-later](LICENSE). Each app keeps its own license, credited in [NOTICE](NOTICE).
