---
name: "MD Studio"
description: "Calm, literary editorial design system for a local-first Markdown reading and writing workspace."
---

## Overview

MD Studio is a local-first Markdown reading and writing workspace for people who keep folders of notes. The interface feels like a quiet desk with warm paper, crisp ink, thin rules, and generous breathing room—never a noisy SaaS dashboard. Every surface steps softly away from the page so the writer's prose, diagrams, and folder tree remain the focus.

## Colors

The palette pairs warm uncoated paper (`#F7F3EA`) and deep charcoal ink (`#1E1C19`) with a muted teal-olive primary (`#2F6F62`) for active states and sync indicators, and a warm amber highlight (`#C98B3A`) for callouts, active tags, and syntax accents.

- **Warm Paper & Ink:** `#F7F3EA` serves as the primary canvas, with `#FEFCF8` for raised reading sheets and `#F4F0E7` / `#E6E2D9` for sidebars and recessed panels.
- **Teal-Olive (`#2F6F62`):** Used for primary actions, active folder/note indicators, and synced status pills.
- **Amber (`#C98B3A`):** Used sparingly for highlights, active search matches, and literary callouts.
- **Thin Rules:** `#E6E2D9` and `#C9C6BE` form 1px structural dividers instead of heavy card borders.

```yaml
colors:
  primary: "#2F6F62"
  on-primary: "#FFFFFF"
  primary-container: "#E9F3EF"
  on-primary-container: "#00382F"
  accent: "#C98B3A"
  on-accent: "#303030"
  accent-container: "#FFEEDE"
  on-accent-container: "#472A00"
  surface: "#F7F3EA"
  surface-lowest: "#FEFCF8"
  surface-low: "#F4F0E7"
  surface-container: "#EFECE3"
  surface-high: "#E6E2D9"
  on-surface: "#1E1C19"
  on-surface-muted: "#605E58"
  outline: "#C9C6BE"
  outline-subtle: "#E6E2D9"
  success: "#2F6F62"
  on-success: "#FFFFFF"
  warning: "#A36B1B"
  on-warning: "#060606"
  error: "#BA1A1A"
  on-error: "#FFFFFF"
```

## Typography

MD Studio uses a three-voice typographic system: **Cormorant** for document titles and long-form editorial reading, **Lato** for crisp UI chrome, navigation trees, and metadata, and **Red Hat Mono** for Markdown source, fenced code blocks, and diagram definitions.

```yaml
typography:
  display-lg:
    fontFamily: "Cormorant"
    fontSize: 40px
    fontWeight: 600
    lineHeight: 48px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Cormorant"
    fontSize: 30px
    fontWeight: 600
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Cormorant"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Cormorant"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: 0px
  title-md:
    fontFamily: "Lato"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-sm:
    fontFamily: "Lato"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  editorial-lg:
    fontFamily: "Cormorant"
    fontSize: 19px
    fontWeight: 500
    lineHeight: 30px
    letterSpacing: 0px
  editorial-md:
    fontFamily: "Cormorant"
    fontSize: 17px
    fontWeight: 500
    lineHeight: 28px
    letterSpacing: 0px
  body-md:
    fontFamily: "Lato"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Lato"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Lato"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Lato"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.4px
  mono-md:
    fontFamily: "Red Hat Mono"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Red Hat Mono"
    fontSize: 11px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

Desktop screens use a 1440×900 workspace frame divided by 1px hairline rules into balanced functional columns (a 260px library rail, a generous reading/editing canvas with `max-w-prose` measure, and a 260px inspector rail, or a 50/50 split view). Mobile screens use a 390×844 single-column layout with 16px outer margins and a fixed bottom bar. All spacing follows a 4px/8px rhythm.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy relies on tonal paper layering (`surface-low` for rails, `surface` for the main desk, `surface-lowest` for raised reading sheets and diagram blocks) and crisp 1px hairline rules (`outline-subtle`). Floating action buttons and toolbars use soft, low-opacity warm shadows (`0 2px 10px rgba(30, 28, 25, 0.08)`). No glassmorphism, no backdrop-blur, and no neon or purple gradients.

## Shapes

Corners are restrained and architectural—small radii (`4px`–`8px`) for buttons, inputs, code blocks, and diagram frames, with pill radii reserved strictly for compact status pills and tag chips. No oversized rounded cards.

```yaml
rounded:
  sm: 4px
  DEFAULT: 6px
  md: 8px
  lg: 10px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are quiet and immediate. Hover and toggle states settle within 120ms using an ease-out curve; drawers and panel switches take 200ms. Nothing loops or pulses.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

Copy is literary, concise, and matter-of-fact. Sentence case is used across all headings, buttons, and labels. Sync states are plain and trustworthy ("Saved locally", "Synced to S3", "Offline · 2 pending"). Dates use concise editorial format (`Dec 6`, `Nov 28`) and counts use `tabular-nums`.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **List** → `@components/list.html` — `list-single`, `list-two-line`, `list-leading-icon`, `list-trailing-action`, `list-interactive`, `list-interactive-2`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
