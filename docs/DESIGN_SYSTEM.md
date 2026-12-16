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
| borderStrong | #64748B | #8091AC | **added**: input borders / focus need 3:1 (WCAG 1.4.11)                          |
| muted        | #475569 | #CBD5E1 | **darker / lighter**: spec values were 4.34:1 / 4.15:1 on `secondary` (< 4.5 AA) |
| text         | #0F172A | #F8FAFC | —                                                                                |
| accent       | #443C73 | #D7C9FF | Ink and lavender                                                                 |
| onAccent     | #F8FAFC | #0F172A | added                                                                            |
| danger       | #B91C1C | #FCA5A5 | added                                                                            |

Contrast tests cover body text, secondary text and errors on solid surfaces,
ambient backgrounds and composited glass. Input borders are checked against
both solid surfaces and glass.

## Scale

Spacing follows a 4-point scale (`p-4` = 16px). Radii: sm 4, md 8, lg 12, xl 20, 2xl 28.
Touch targets are at least 48 (`min-h-12`). Body text is 16/24. Editor text
sizes are 16 / 18 / 21, selectable in Settings.

## Usage

Use NativeWind classes backed by tokens (`bg-surface`, `text-muted`,
`border-border-strong`), never hex literals in components. When a prop needs
a raw color, read it from `useTheme().colors`.

## Type

Three roles. Kirsty Regular (`font-title`) sets headings, dates and entry
titles. Source Serif 4 (`font-body`) sets previews, prose, metadata and fields,
including the editor. Hapna Slab Serif DemiBold (`font-label`) sets buttons and
tab labels. All load from a CDN (`mobile/src/theme/fonts.ts`), by the app and by
the editor WebView; no files are committed. Without a connection or a cached
copy, text falls back to system fonts.

## Signature

`DateMark`: a day set like the head of a diary page, a large serif numeral with
weekday and month beside it. Used on Home (large), the journal's day headers and
the calendar's selected day. It is the one bold element; keep the rest quiet.

## Principles

Quiet glass. A static blue and violet backdrop sits behind flat content. Glass
is for navigation only (tab bar, editor header); everything else is separated
by hairlines and space, never boxed in cards. Entries are ruled rows with a
date column (`EntryRow`). Inputs and the editor page stay opaque. Solid accent
fills identify primary actions and selected calendar days.

## Android status and keyboard

Journal hides the Android status bar while open. The replacement shows local
time, battery percentage and the current ringer mode. The local Android module
in `mobile/modules/journal-status` reads system state without changing it.
Build the Android app to include this module. Expo Go shows the time and
available battery data and omits the ringer indicator.

The keyboard reduces the auth heading and editor title, hides the tab bar and
leaves auth actions reachable by scrolling. Android uses resize mode.
