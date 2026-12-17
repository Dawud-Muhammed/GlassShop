# Hero & Eyewear 3D Animation Architecture

## Overview
The default storefront hero in `components/HeroSection.tsx` displays one [responsive showroom photograph](../../../docs/hero-artwork.md) with a live headline and link. It needs no WebGL. Keep the image selection rules in sync with `campaign.css`, the initial HTML in `public-content.blade.php` and image preloads in `app.blade.php`.

When the shop publishes a custom portrait, the campaign layers the metallic backdrop, ring and uploaded portrait. GSAP handles the opening reveal and pointer motion. On the first mouse movement, `ring.ts` traces the transparent rim into a Three.js mesh, maps its original texture and refracts the backdrop. Touch-only devices, reduced-motion users and browsers without WebGL retain the original static image layers.

The product viewer uses the independent eyewear rig.

## Key Modules
- `heroPose.ts`: Pure `pose(progress, options)` function mapping normalized progress `p ∈ [0, 1]` to exact camera orbit (`yaw`, `pitch`, `distance`), 9 named eyewear part offsets/rotations (`front`, `lensL/R`, `hingeL/R`, `templeL/R`, `padsL/R`), floor contact shadow parameters, and UI opacity/caption/collection reveal states. Tested via Vitest (`heroPose.test.ts`).
- `eyewearModel.ts`: Procedural eyewear geometry built with `ExtrudeGeometry`, bevels, face-wrap curvature, `CatmullRomCurve3` nose pad arms, and `MeshPhysicalMaterial` (Deep Ink Navy `#0B1B2B` clearcoat acetate, Lens Brass `#C8963E` hardware, and clear transmissive lenses with ink-tinted beveled edges).
- `studio.ts`: On-demand Three.js WebGL renderer with procedural `PMREMGenerator` studio softboxes, directional key + rim lighting, dynamic floor contact shadow, DPR capping (`1.5` mobile / `2.0` desktop), >20ms frame-time adaptive downscaling, `IntersectionObserver` off-screen pause, and full resource disposal.
- `OpticalScene.tsx`: Lazy-loads `studio.ts` after first paint using `/hero-poster.svg` as a loading placeholder, exposes imperative `applyPose()` without React state re-renders, and activates `FallbackSvgRig.tsx` only on genuine WebGL creation failure or context loss.
