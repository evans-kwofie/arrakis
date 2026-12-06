import { Extension, InputRule } from "@tiptap/react";
import type { StudioPreferences } from "./studioPreferences";

// Read current preferences when a rule runs, keeping the document and undo history intact.
export function studioInputRules(preferences: () => StudioPreferences) {
  const rule = (find: RegExp, replace: string, setting: "smartQuotes" | "automaticDashes") => new InputRule({
    find,
    handler: ({ state, range, match }) => {
      if (!preferences()[setting]) return null;
      const offset = match[1] ? match[0].lastIndexOf(match[1]) : 0;
      state.tr.insertText(replace, range.from + offset, range.to);
    },
  });
  return Extension.create({
    name: "studioTypography",
    addInputRules() {
      return [
        rule(/(?:^|[\s([{—–])(")$/, "“", "smartQuotes"),
        rule(/"$/, "”", "smartQuotes"),
        rule(/(?:^|[\s([{—–])(')$/, "‘", "smartQuotes"),
        rule(/'$/, "’", "smartQuotes"),
        rule(/--$/, "—", "automaticDashes"),
      ];
    },
  });
}
