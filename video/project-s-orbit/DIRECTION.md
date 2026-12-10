# Production direction / revision notes

## Approved feedback
- Preserve the approved near-black Three.js direction.
- Lifted components retain the app's actual outline, including corner curvature.
- Faster, smoother motion; raise copy to make it effortless to find.
- Silent. No creator name, handle or credits in the film.

## Root cause and correction
The proof used RoundedBoxGeometry for a thin backing. Its radius is clamped by the smallest dimension (the thickness), making the silhouette effectively square despite the nominal 0.20 radius. Production uses a single circular-arc Shape for both the face and ExtrudeGeometry backing, with bevel disabled. Thus backing depth cannot alter the outline. Texture extraction is additionally alpha-clipped with the matching 36px screen-space roundRect. Card dimensions and placement derive from the same 540px-to-world transform as the screen, rather than approximate constants. Lifted source pixels are removed from their original position while raised.

## Timing / composition
- Copy begins at 31% viewport height instead of a low lower-third.
- Primary copy 46px; supporting copy 21px, brighter and line-height 1.55.
- 0.55s ease-out copy entrance; 0.8s card lift instead of 1.7s.
- 1.1s camera reveal and 1.5s pullback with bounded quintic smootherstep.
- Restrained camera drift while real source interactions play at their original speed.
- Reading holds are retained; the film is 91 seconds, not sped-up footage.

## Motion-design skills reviewed
Read via GitHub API, not executed as third-party code:
- https://github.com/cucoleadan/product-video-skills/blob/main/skills/animation-principles/SKILL.md
- https://github.com/cucoleadan/product-video-skills/blob/main/skills/shot-composition/SKILL.md
- https://github.com/cucoleadan/product-video-skills/blob/main/skills/motion-art-direction/SKILL.md

Applied: role-specific ease-out vs reposition easing, shorter hero transitions, one primary motion at a time, title-safe negative space, limited secondary motion and consistent lighting. Audio guidance does not apply: this deliverable has no audio.
