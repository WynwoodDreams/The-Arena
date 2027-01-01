# Design principles

These describe the root dashboard. The operations room and the board have their own styles, so match the page you are editing.

1. **Readable at a glance.** Verdict first, one row per item, a status mark on each. Avoid paragraphs on screen.
2. **Color carries status.** Green passed, gray reported, orange missing data or needs checking, red failed, hatched red no report. Do not use these for decoration, and never rely on color alone.
3. **Use the existing variables.** Colors, spacing and easing are at the top of `dashboard.css`. Reuse them before adding a value.
4. **Two typefaces.** Montserrat for the interface, Plex Mono for terminal and data. Both are served from `assets/`.
5. **Motion has a reason.** It shows a report arriving or being replayed. Every animation needs a `prefers-reduced-motion` alternative.
6. **Phones are first class.** Nothing essential is hidden or cut off on a small screen, and the page never scrolls sideways.
7. **Works from a keyboard.** Real buttons and links, visible focus, labels on inputs.
8. **Plain words.** Say what happened and what to do next.
9. **Every state is designed.** Loading, empty, failed, locked and not set up.
