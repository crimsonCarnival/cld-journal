# Design system

Source of truth: `packages/design-tokens/src/index.ts`. The values are plain
data, shared by mobile now and by web later.

## Colors

The spec's slate palette, with three accessibility adjustments that
`contrast.test.ts` verifies:

| Token        | Light   | Dark    | Change from spec                                                                 |
| ------------ | ------- | ------- | -------------------------------------------------------------------------------- |
| background   | #F8FAFC | #0F172A | —                                                                                |
| surface      | #FFFFFF | #1E293B | —                                                                                |
| secondary    | #F1F5F9 | #334155 | —                                                                                |
| border       | #E2E8F0 | #475569 | — (decorative separators only)                                                   |
| borderStrong | #64748B | #64748B | **added**: input borders / focus need 3:1 (WCAG 1.4.11)                          |
| muted        | #475569 | #CBD5E1 | **darker / lighter**: spec values were 4.34:1 / 4.15:1 on `secondary` (< 4.5 AA) |
| text         | #0F172A | #F8FAFC | —                                                                                |
| accent       | #334155 | #CBD5E1 | —                                                                                |
| onAccent     | #F8FAFC | #0F172A | added                                                                            |
| danger       | #B91C1C | #FCA5A5 | added                                                                            |

Tests guarantee: text, muted and danger reach ≥ 4.5:1 on every background;
onAccent reaches ≥ 4.5:1 on accent; borderStrong reaches ≥ 3:1.

## Scale

Spacing follows a 4-point scale (`p-4` = 16px). Radii: sm 4, md 8, lg 12.
Touch targets are at least 48 (`min-h-12`). Body text is 16/24. Editor text
sizes are 16 / 18 / 21, selectable in Settings.

## Usage

Use NativeWind classes backed by tokens (`bg-surface`, `text-muted`,
`border-border-strong`), never hex literals in components. When a prop needs
a raw color, read it from `useTheme().colors`.

## Type

Two voices. What the user wrote (titles, previews, editor body) and dates are
set in the device's serif (`font-serif`: Noto Serif on Android, Georgia on
iOS). Controls and labels use the system sans. No bundled fonts.

## Signature

`DateMark`: a day set like the head of a diary page, a large serif numeral with
weekday and month beside it. Used on Home (large), the journal's day headers and
the calendar's selected day. It is the one bold element; keep the rest quiet.

## Principles

Calm, flat and minimal. No gradients, no nested cards, no dashboards. Use
generous whitespace around writing. Motion is short (150–250 ms) and is
skipped when reduce-motion is on (milestone 8).
