# PhyloRecViewer documentation

**English** | [中文](./README.zh-CN.md)

This is the entry point for the documentation set. It separates user guides, contributor guides, policies, and maintainer references so each document has one clear purpose and a known source of truth.

## Documentation map

| Document | Audience | Purpose |
|---|---|---|
| [Project README](../README.md) | Everyone | Product overview, installation, quick start, citation, and project architecture |
| [User manual](./USER_MANUAL.md) | Users | Complete interface and behaviour reference, file formats, shortcuts, session schema, known limits |
| [CLI reference](./CLI.md) | Users, automation | Headless commands, session input, export formats, exit codes, and limitations |
| [Contributing guide](../CONTRIBUTING.md) | Contributors, maintainers | Development setup, checks, benchmarks, code and documentation standards, release process |
| [Security policy](../SECURITY.md) | Users, reporters | Threat model, supported versions, reporting channel, scope, existing hardening |
| [Code of conduct](../CODE_OF_CONDUCT.md) | Community | Community expectations and enforcement |
| [Changelog](../CHANGELOG.md) | Users, maintainers | Release history and user-visible changes |
| [Citation metadata](../CITATION.cff) | Users, reference managers | Machine-readable citation record for the archived releases |
| [Third-party notices](../THIRD-PARTY-NOTICES.md) | Users, redistributors | Third-party data and code included with the project |
| [Benchmark data](../data/README.md) | Users, maintainers | Frozen benchmark tables, manifest, and reproduction commands |
| [UI glossary](./GLOSSARY-UI.md) | Maintainers | Canonical Chinese/English interface terminology and forbidden aliases |
| [UI style guide](./STYLE-GUIDE-UI.md) | Maintainers | Rules for interface copy, punctuation, and localisation |

Chinese editions: [README](../README.zh-CN.md), [user manual](./USER_MANUAL.zh-CN.md), [CLI reference](./CLI.zh-CN.md), [contributing guide](../CONTRIBUTING.zh-CN.md), [security policy](../SECURITY.zh-CN.md), [code of conduct](../CODE_OF_CONDUCT.zh-CN.md), [third-party notices](../THIRD-PARTY-NOTICES.zh-CN.md), [benchmark data](../data/README.zh-CN.md), and [this index](./README.zh-CN.md).

## Documentation conventions

- **One source of truth per fact.** Behaviour is documented from the application and scripts, not inferred from memory. Version numbers, ranges, schema fields, and file-format limits are quoted from `src/` or from the machine-readable metadata.
- **Bilingual pairs.** User- and contributor-facing guides use an English primary file plus a sibling `.zh-CN.md` translation, in the same section order and with matching tables. Update both sides in the same change. Live exceptions are: `LICENSE` (verbatim MIT text), `CITATION.cff` (machine-readable metadata), `CHANGELOG.md` (release history), the GitHub forms in `.github/`, and the maintainer-facing UI copy notes (`GLOSSARY-UI.md`, `STYLE-GUIDE-UI.md`).
- **Scope of this repository.** It contains product documentation and source code. Internal development plans, review records, fix/verification reports, and manuscript or publication-preparation material are intentionally kept outside version control.
- **Versioned documents.** The user manual and CLI reference state their applicable version at the top. The current application version is `0.4.0`; release metadata lives in [CITATION.cff](../CITATION.cff) and the repository release tags.
- **Links and checks.** Relative links must point to tracked files. `npm run check:tracked` verifies them in CI and locally, so run it after adding or moving documentation.
- **When behaviour changes.** Update the relevant manual section, CLI reference, README summary, and both language files in the same pull request. Record user-visible changes in the [changelog](../CHANGELOG.md).

## Getting started

- New user: [User manual](./USER_MANUAL.md) or [README quick start](../README.md#usage).
- Automation or batch export: [CLI reference](./CLI.md).
- First contribution: [Contributing guide](../CONTRIBUTING.md) and `.github/PULL_REQUEST_TEMPLATE.md`.
- Reporting a problem: [Security policy](../SECURITY.md) for vulnerabilities; GitHub issue forms for bugs and feature requests.