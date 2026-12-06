export function studioSidebarShortcuts() {
  const mac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform);
  const modifier = mac ? "⌘" : "Ctrl";
  const ariaModifier = mac ? "Meta" : "Control";
  return {
    mac,
    contents: { label: `${modifier} + Shift + 1`, aria: `${ariaModifier}+Shift+1`, code: "Digit1" },
    inspector: { label: `${modifier} + Shift + 2`, aria: `${ariaModifier}+Shift+2`, code: "Digit2" },
  };
}
