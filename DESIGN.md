---
name: Flick
description: High-speed local photo triage app styled after a 35mm darkroom contact sheet on Android Material 3.
colors:
  emulsion-ground: "#141413"
  emulsion-surface: "#1C1B19"
  emulsion-card: "#21201E"
  emulsion-tonal: "#2A2825"
  emulsion-outline: "#363430"
  archival-ivory: "#F7F4EC"
  ash-muted: "#B4AFA4"
  ash-subtle: "#7F7B72"
  daylight-ground: "#F2EFE9"
  daylight-surface: "#FAF8F3"
  daylight-card: "#FFFFFF"
  daylight-tonal: "#E6E2D8"
  daylight-outline: "#D1CCC0"
  daylight-ink: "#181816"
  daylight-muted: "#57544D"
  grease-vermilion: "#E5482E"
  grease-vermilion-filled: "#C43118"
  grease-vermilion-container: "#361C18"
  grease-vermilion-ink: "#FF8A75"
  contact-emerald: "#2E9E6B"
  contact-emerald-filled: "#1C7C50"
  contact-emerald-container: "#183024"
  contact-emerald-ink: "#66DDA3"
typography:
  headline:
    fontFamily: "System (Roboto on Android)"
    fontSize: "24px"
    fontWeight: 700
    letterSpacing: "-0.4px"
  title:
    fontFamily: "System (Roboto on Android)"
    fontSize: "20px"
    fontWeight: 700
  body:
    fontFamily: "System (Roboto on Android)"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: "System (Roboto on Android)"
    fontSize: "13px"
    fontWeight: 600
  counter:
    fontFamily: "System (Roboto on Android)"
    fontSize: "11px"
    fontWeight: 700
    letterSpacing: "1.1px"
    fontFeature: "tabular-nums"
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-toss:
    backgroundColor: "{colors.grease-vermilion-container}"
    textColor: "{colors.grease-vermilion-ink}"
    rounded: "{rounded.pill}"
    height: "56px"
  button-keep:
    backgroundColor: "{colors.contact-emerald-container}"
    textColor: "{colors.contact-emerald-ink}"
    rounded: "{rounded.pill}"
    height: "56px"
  button-destructive-filled:
    backgroundColor: "{colors.grease-vermilion-filled}"
    textColor: "#FFFFFF"
    rounded: "{rounded.pill}"
    height: "54px"
  card-specimen:
    backgroundColor: "{colors.emulsion-card}"
    rounded: "{rounded.lg}"
    padding: "8px"
  chip-scope:
    backgroundColor: "{colors.emulsion-tonal}"
    textColor: "{colors.archival-ivory}"
    rounded: "{rounded.pill}"
    height: "48px"
---

# Design System: Flick

## Overview

**Creative North Star: "The 35mm Darkroom Contact Sheet"**

Flick approaches high-volume mobile gallery cleanup like sorting negatives across a darkroom light table. Every screen keeps interface chrome restrained so untinted photographs command the viewport, paired with crisp tabular roll counters and unmistakable grease-pencil triage marks (`TOSS` vs `KEEP`).

The system ships first-class Darkroom (`#141413`) and Daylight (`#F2EFE9`) schemes under Android's automatic system appearance setting (`userInterfaceStyle: "automatic"`), with an explicit appearance selector in **Settings**. Generic purple/pink dating-app gradients, floating multi-card shadow stacks, and decorative chrome are deliberately avoided.

**Key Characteristics:**
- Untinted, border-framed specimen cards (`#21201E` darkroom / `#FFFFFF` daylight)
- Tabular numeric progress counters (`X / Y`, `N TRASHED · M KEPT`)
- Semantic grease-pencil vermilion and contact-sheet emerald reserved exclusively for Trash and Keep/Rescue states
- Minimum `48dp` Android touch targets across every dock button, chip, search bar, and modal control

## Colors

Restrained neutral surfaces paired with two semantic triage hues (`grease-vermilion` for Toss/Delete, `contact-emerald` for Keep/Rescue), tuned separately for Darkroom and Daylight contrast compliance.

### Primary
- **Grease-Pencil Vermilion** (`#E5482E` border/stroke, `#C43118` filled white-text CTA, `#361C18` container, `#FF8A75` container text in Darkroom; `#D1361D` / `#BD2E17` / `#FCE7E3` / `#A82612` in Daylight): Marks left-swipe deletions, `TOSS` drag stamps, `Review (N)` active pills, and the final batch delete button.

### Secondary
- **Contact-Sheet Emerald** (`#2E9E6B` border/stroke, `#1C7C50` filled white-text CTA, `#183024` container, `#66DDA3` container text in Darkroom; `#1F8054` / `#1A734B` / `#E2F4EA` / `#155D3C` in Daylight): Marks right-swipe keeps, `KEEP` drag stamps, and rescued thumbnails in the review grid.

### Neutral
- **Emulsion Ground** (`#141413` Darkroom / `#F2EFE9` Daylight): Root canvas and edge-to-edge safe-area backdrop.
- **Emulsion Surface & Card** (`#1C1B19` / `#21201E` Darkroom; `#FAF8F3` / `#FFFFFF` Daylight): Elevated card frames, bottom review footer, and modal sheets.
- **Emulsion Tonal & Outline** (`#2A2825` / `#363430` Darkroom; `#E6E2D8` / `#D1CCC0` Daylight): Scope chips, secondary buttons, track rails, and 1px hairline borders.
- **Archival Ivory & Ash** (`#F7F4EC` / `#B4AFA4` Darkroom; `#181816` / `#57544D` Daylight): Primary labels, filenames, and muted metadata.

### Named Rules
**The Semantic Color Discipline Rule.** Vermilion and emerald appear only on Toss/Keep actions, drag stamps, and review status markers; neutral ink and tonal surfaces carry all navigation, progress bars, and album controls.

## Typography

**Display & Body Font:** Platform system sans (`Roboto` on Android, system sans stack on web).

**Character:** Workhorse Material 3 legibility with strict `tabular-nums` alignment on every changing counter, dimension, and roll index so numbers never jitter during fast swiping.

### Hierarchy
- **Brand / Headline** (`700`, `24px`, `-0.4px` tracking): `FolderBrowser` title & header mark.
- **Title** (`700`, `20px`): Sheet titles (`Settings`, `Trash Bucket (N)`) and drag stamps (`20px`, `800` weight, `1.5px` tracking).
- **Body / Button Label** (`600–700`, `14–16px`): Primary `Trash` / `Keep` / `Move to Recycle Bin` actions and folder rows.
- **Metadata / Caption** (`400–600`, `12–13px`, `tabular-nums`): Filename, dimensions, capture date, and folder summary.
- **Folder & Progress Counter** (`700`, `11–12px`, `0.6–1.1px` tracking, uppercase, `tabular-nums`): `12 / 140`, `2 TRASHED · 10 KEPT`, and corner frame tags.

### Named Rules
**The Tabular Counter Rule.** Every numeric counter (`X / Y`, `Bin (N)`, folder totals) sets `fontVariant: ['tabular-nums']`.

## Layout

Single-column portrait shell capped at `480px` max width on wide screens, anchored inside `SafeAreaView` (`edges={['top', 'bottom']}`) for Android edge-to-edge window insets. Primary Swipe Deck viewport splits cleanly into:
1. `48dp` top bar (`< Folder` pill + `Bin (N)` pill + `Done` toggle + `Settings` button)
2. Tabular folder counter strip (`X / Y` and `M TRASHED · K KEPT`) + `4dp` progress bar
3. Full-height `SwipeCard` stage (`flex: 1`)
4. Thumb-zone `56dp` 3-button dock (`Trash`, fixed-slot `Undo`, `Keep`).

`BucketSheet` renders a virtualized 4-column square thumbnail grid (`FlatList`) where tapping any thumbnail rescues it out of the Bucket, paired with `Rescue All` and a sticky `Move N to Recycle Bin` action footer.

## Elevation & Depth

Flat tonal layering with `1px` structural hairline borders (`#363430` darkroom / `#D1CCC0` daylight) instead of heavy drop shadows. Depth on the swipe deck is conveyed physically by peeking the next card beneath the active card (`scale: 0.96 -> 1.0`, `opacity: 0.72`, `8px` top offset) and translating/rotating (`±8deg`) the dragged card on `useNativeDriver: true`.

### Named Rules
**The Tonal Edge Rule.** Elevation is expressed through surface tone steps and 1px hairline borders; avoid decorative glow shadows around photo frames.

## Shapes

- **Cards & Modals:** `16px` (`RADII.lg`) outer card and bottom-sheet corners; `12px` (`RADII.md`) inner photo frames, grid cells, and bottom status strip.
- **Controls & Chips:** Full pill (`999px`) on all action buttons (`Toss`, `Undo`, `Keep`, `Review`, `Delete`), scope chips, and setting pills.
- **Badges:** `6px` (`01A` corner frame tag) and `4px` (review thumbnail index tag).

## Components

### Buttons
- **Shape:** Full pill (`999px`), minimum `48dp` height (`54–56dp` for primary dock and footer CTAs).
- **Toss / Keep Dock:** Tonal container (`#361C18` / `#183024` darkroom) with 1px semantic border (`#E5482E` / `#2E9E6B`) and high-contrast foreground (`#FF8A75` / `#66DDA3`).
- **Destructive / Continue CTA:** Filled `tossFilled` (`#C43118`) or `keepFilled` (`#1C7C50`) with `#FFFFFF` label and icon (`≥ 5.1:1` contrast).

### Chips
- **Style:** `48dp` pill (`surfaceTonal` fill + `1px` `outline`), active selection flips to `accent` fill with `onAccent` text.

### Cards / Containers
- **Specimen Card (`SwipeCard`):** `16px` radius, `8px` inner padding, `1px` `outline` border, edge-to-edge `cover` photo/video frame (tap toggles `contain` inspection; video badge opens external player), top-left frame tag, single-line filename + `width×height · date` footer.
- **Trash Bucket Grid Cell (`BucketSheet`):** `1:1` aspect ratio thumbnail in a 4-column virtualized `FlatList`, `10px` radius, `1px` `outline` border, top-right rescue badge (`x`) and error fallback state.

## Do's and Don'ts

### Do:
- **Do** keep photographs completely untinted and free of text captions over the image center; only corner frame/video badges and active-drag `TRASH`/`KEEP` stamps sit over the frame.
- **Do** keep every interactive touch target at `>= 48dp` (`TOUCH_MIN`) with `>= 8dp` spacing between adjacent dock targets.
- **Do** keep disabled `Undo` in layout with fixed dock geometry so `Trash`/`Keep` never shift horizontally.

### Don't:
- **Don't** use raw `#E5482E` or `#2E9E6B` behind `#FFFFFF` text; always use the darkened filled variants (`#C43118` / `#1C7C50`) for white-on-color AA contrast.
- **Don't** load or serialize 10,000+ gallery entries synchronously during a swipe gesture; keep MediaStore queries keyset-paginated and persistence debounced/sharded.
- **Don't** interrupt left-swipes with per-photo delete modals; queue left-swiped items in the persistent Trash Bucket (`BucketSheet`) until the user rescues or confirms **Move to Recycle Bin**.
