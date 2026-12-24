# Arrakis interface

The interface uses quiet desktop surfaces, readable controls, and consistent grouping. The library and manuscript retain serif book typography; navigation, settings, and metadata use the operating system's sans-serif UI font.

## Foundations

Shared tokens live in `src/ThemeOverrides.css`:

- `--ui-main`, `--ui-sidebar`, and `--ui-surface` separate the workspace, navigation, and grouped content.
- `--ui-text`, `--ui-text-secondary`, and `--ui-muted` establish a restrained text hierarchy in both appearances.
- Body controls use 13px type, captions 12px, and primary row labels 14px. Avoid tiny labels to make a panel fit; let it scroll instead.
- `--ui-focus` marks keyboard focus, switches, and selected appearance choices. Ordinary buttons and navigation selections remain neutral.
- Controls use 8px corners; grouped settings use 14px corners. Prefer separators within a group to individual boxes around every row.

## Application

Use `Button` for standard actions and its existing variants for hierarchy. Keep destructive actions behind a clear confirmation with the item name and scope.

Settings pair a label and concise explanation on the left with its control on the right. Theme choices have a visible selected state and an accessible pressed state. Studio switches retain their labels and keyboard operation.

Keep book content independent of the application theme. Reader panels use the active page palette and a restrained black shadow rather than a shadow derived from light text in night mode. Search inputs keep their existing borderless focus treatment.

Check both appearances, system-theme changes, and the 960 x 640 minimum desktop window. Panels may scroll vertically; primary controls must remain reachable.

## Verification

- `node scripts/check-interface.mjs`: theme changes, navigation, writing preferences, and minimum-window layout.
- `node scripts/check-reader-chrome.mjs`: search, page appearance, radio, and narrow reader controls.
- Set `ARRAKIS_SCREENSHOTS` to a temporary directory to capture the checked screens.
- The shelf, manuscript image/export, and manuscript deletion checks cover the interactions shared controls support.
