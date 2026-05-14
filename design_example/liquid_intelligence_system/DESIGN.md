---
name: Liquid Intelligence System
colors:
  surface: '#f7f9fb'
  surface-dim: '#d8dadc'
  surface-bright: '#f7f9fb'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f2f4f6'
  surface-container: '#eceef0'
  surface-container-high: '#e6e8ea'
  surface-container-highest: '#e0e3e5'
  on-surface: '#191c1e'
  on-surface-variant: '#43474c'
  inverse-surface: '#2d3133'
  inverse-on-surface: '#eff1f3'
  outline: '#73777c'
  outline-variant: '#c3c7cc'
  surface-tint: '#4c6172'
  primary: '#4a5e70'
  on-primary: '#ffffff'
  primary-container: '#627789'
  on-primary-container: '#fcfcff'
  inverse-primary: '#b4c9dd'
  secondary: '#546067'
  on-secondary: '#ffffff'
  secondary-container: '#d5e1ea'
  on-secondary-container: '#59646b'
  tertiary: '#565d63'
  on-tertiary: '#ffffff'
  tertiary-container: '#6f757c'
  on-tertiary-container: '#fcfcff'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#cfe5fa'
  primary-fixed-dim: '#b4c9dd'
  on-primary-fixed: '#061d2d'
  on-primary-fixed-variant: '#35495a'
  secondary-fixed: '#d8e4ec'
  secondary-fixed-dim: '#bcc8d0'
  on-secondary-fixed: '#121d23'
  on-secondary-fixed-variant: '#3d484f'
  tertiary-fixed: '#dde3eb'
  tertiary-fixed-dim: '#c1c7cf'
  on-tertiary-fixed: '#161c22'
  on-tertiary-fixed-variant: '#41474e'
  background: '#f7f9fb'
  on-background: '#191c1e'
  surface-variant: '#e0e3e5'
typography:
  display-lg:
    fontFamily: Hanken Grotesk
    fontSize: 48px
    fontWeight: '300'
    lineHeight: 56px
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Hanken Grotesk
    fontSize: 24px
    fontWeight: '400'
    lineHeight: 32px
    letterSpacing: -0.01em
  body-base:
    fontFamily: Hanken Grotesk
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
    letterSpacing: '0'
  label-sm:
    fontFamily: Geist
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: 0.05em
  mono-code:
    fontFamily: Geist
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
    letterSpacing: '0'
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  unit: 4px
  gutter: 24px
  margin: 40px
  container-max: 1440px
  surface-padding: 1.5rem
---

## Brand & Style

This design system embodies a "Liquid Glass" aesthetic, specifically tailored for an agentic browser where the interface feels like a translucent layer of water over information. The brand personality is serene, highly intelligent, and unobtrusive. It prioritizes a sense of "airiness" to reduce the cognitive load of complex AI-driven tasks.

The style is a refined evolution of Glassmorphism, utilizing high-density backdrop blurs (60px+) and ultra-thin, low-contrast "frosted" borders. The interface should feel like it is floating in a zero-gravity environment, with elements reacting to user presence with fluid, organic motion rather than mechanical transitions. The target audience is power users and researchers who require a calm, focused environment for deep work.

## Colors

The color palette is strictly desaturated, relying on a range of "Atmospheric Grays" and "Glacier Blues" to create a sense of depth without visual noise.

- **Primary:** A muted Slate Blue (#7D92A5) used for active states and subtle accents.
- **Secondary:** A soft Steel Mist (#B8C4CC) for secondary icons and supporting text.
- **Tertiary:** A light, airy Cloud White (#E2E8F0) for strokes and subtle separations.
- **Neutral:** The base Foundation White (#F8FAFC), used primarily in its semi-transparent state.

Backgrounds should never be 100% opaque. Surfaces use a "Glass Surface" token: `rgba(248, 250, 252, 0.4)` with a heavy backdrop blur. Avoid any high-vibrancy or neon colors to maintain the "calm tech" philosophy.

## Typography

The typography system is built for extreme clarity and a technical-yet-humanist feel. 

- **Primary Typeface:** **Hanken Grotesk** is used for its sharp, contemporary geometry and exceptional legibility in light weights. Headlines should utilize the lighter weights (300) to emphasize the "airy" feel.
- **Utility Typeface:** **Geist** is used for labels, small captions, and agentic outputs/code snippets to provide a precise, developer-centric edge to the browser's technical capabilities.

Large display text should use tighter letter spacing to maintain a structured look, while small labels should be slightly tracked out for readability against blurred backgrounds.

## Layout & Spacing

The layout follows a fluid-grid philosophy with generous negative space to prevent the UI from feeling "crowded." 

- **Grid:** A 12-column system with wide 24px gutters. 
- **Margins:** Desktop margins are set to a minimum of 40px to ensure the glass elements have room to "breathe" against the viewport edges.
- **Rhythm:** All spacing is based on a 4px baseline unit. 
- **Adaptability:** On mobile, the grid collapses to a 4-column layout with 16px margins. High-blur backgrounds are maintained on mobile but with slightly higher opacity (0.7) to ensure legibility on smaller, moving screens. 
- **Floating Panels:** Key agentic controls should not be pinned to edges; they should float with consistent `surface-padding` from the nearest container.

## Elevation & Depth

In this design system, depth is achieved through optical physics rather than traditional drop shadows.

1.  **Z-Index 0 (Background):** A soft, multi-colored desaturated gradient (e.g., very light blue to grey) that provides the "back-light" for the glass.
2.  **Z-Index 10 (Main Surface):** 40% opacity neutral white with a 60px backdrop blur. A 1px solid border at 10% white opacity provides the edge definition.
3.  **Z-Index 20 (Floating Modals/Agents):** 60% opacity neutral white with an 80px blur. A "gentle shadow" is applied here: `0px 20px 40px rgba(0, 0, 0, 0.04)`, creating a subtle lift without staining the colors below.
4.  **Interaction:** When hovered, elements should increase in opacity by 10% and the backdrop blur should intensify, mimicking the effect of an object moving closer to the lens.

## Shapes

The shape language is "Liquid-Geometric." While the underlying structure is grid-based, the corners are heavily rounded to suggest smoothness and fluidity.

- **Base Radius:** 0.5rem (8px) for small components like inputs and buttons.
- **Large Radius:** 1.5rem (24px) for primary glass containers and browser panels.
- **Continuous Curvature:** Where possible, use "squircle" or continuous corner smoothing to enhance the organic, liquid feel of the glass panels.

## Components

- **Glass Buttons:** Surfaces should be nearly transparent with a 1px border. On hover, they fill with a 5% primary color tint. Text is always the Primary or Secondary color.
- **Agentic Input:** A wide, pill-shaped field with a high backdrop blur. The "Enter" button is a simple, desaturated icon that glows faintly when text is present.
- **Status Chips:** Small, fully rounded capsules with a 10% opacity background of the Primary color. Use for agent status (e.g., "Thinking," "Searching").
- **Glass Lists:** Items are separated by ultra-thin (0.5px) horizontal lines. Hovering over a list item triggers a subtle "liquid" expansion of the background opacity.
- **Floating Command Bar:** The central hub of the browser. It should be the most elevated element, using the Z-Index 20 rules, featuring a distinct "frosted" texture.
- **Checkboxes/Radios:** Minimalist circles or squares that use a "fill-up" liquid animation when selected, rather than a simple checkmark.