# Asset ID scheme

Every asset has one ID that is used everywhere: the map, tables, URLs, the inspector, tests and any future database. IDs are stable, human-readable, upper case, and never reused for a different asset.

## Patterns

| Asset | Pattern | Example | Regex |
| --- | --- | --- | --- |
| Grid substation (EWURA Annex 22) | `SS-<REGION>-<NAME>` | `SS-DSM-UBUNGO-220` | `^SS-[A-Z]{2,4}-[A-Z0-9-]+$` |
| Power plant | `PP-<REGION>-<NAME>` | `PP-PWA-JNHPP` | `^PP-[A-Z]{2,4}-[A-Z0-9-]+$` |
| Other line endpoint (border point, island, cable joint, not in Annex 22) | `XN-<REGION>-<NAME>` | `XN-ZNZ-ZANZIBAR` | `^XN-[A-Z]{2,4}-[A-Z0-9-]+$` |
| Line | `LN-<KV>-<FROM>-<TO>-<CIRCUIT>` | `LN-220-MSAMVU-KIDATU-2` | `^LN-(400\|220\|132\|66)-[A-Z0-9-]+-[0-9]+$` |
| Region | `RG-<ISO 3166-2>` | `RG-TZ-02` | `^RG-TZ-[0-9]{2}$` |

The regexes are enforced by the zod schemas in `src/schemas/assets.ts`, so `npm run data` fails on a malformed ID.

## Parts

**`<REGION>`** is the administrative region the asset sits in, not the TANESCO zone EWURA prints (those are kept in `regionAsPublished`).

| Code | Region | Code | Region | Code | Region |
| --- | --- | --- | --- | --- | --- |
| ARU | Arusha | KIL | Kilimanjaro | PWA | Pwani (Coast) |
| DSM | Dar es Salaam | LIN | Lindi | RUK | Rukwa |
| DOD | Dodoma | MNY | Manyara | RUV | Ruvuma |
| GEI | Geita | MAR | Mara | SHI | Shinyanga |
| IRI | Iringa | MBE | Mbeya | SIN | Singida |
| KAG | Kagera | MOR | Morogoro | TAB | Tabora |
| KAT | Katavi | MTW | Mtwara | TAN | Tanga |
| KIG | Kigoma | MWA | Mwanza | ZNZ | Zanzibar |
| NJO | Njombe | | | KEN | Kenya (external nodes only) |

**`<NAME>`** is the site name in upper case with words joined by `-`, using the common spelling (`MLANDIZI`, while the annex prints "Malandizi"). Where two stations share a name, the voltage or a number tells them apart: `UBUNGO-220` / `UBUNGO-132`, `KINYEREZI-1` / `KINYEREZI-2`, `CHALINZE-400` / `CHALINZE-132`.

**Line `<FROM>-<TO>`** are the `<NAME>` parts of the two endpoints, in the order EWURA lists them. **`<CIRCUIT>`** starts at 1 and counts parallel circuits between the same pair at the same voltage.

## Rules

1. An ID never changes once published, even if the name, region or position is corrected. Fix the attributes, not the ID.
2. An ID is never reused. A decommissioned asset keeps its ID with a status field (added when first needed).
3. If two published sources describe the same asset, they map to the same ID; each value records which source it came from.
4. Renaming the slug of a substation renames its lines. Do this only before IDs have been shared, and record the old ID in an `aliases` list (to be added when first needed).

## Versioning and effective dates (planned)

V1 has a single snapshot (EWURA December 2025). When a second report is imported, each record will gain `effectiveFrom` and a per-source version, so the twin can show the grid as of a given date without changing IDs.
