import { useEffect, useRef } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import { WritingContent, WritingProject, WritingSection, WritingSectionKind } from "./types";
import { sectionTextStyle } from "./writingDesign";
import { manuscriptStyle } from "./manuscriptStyle";
import { InsertSymbol } from "./InsertSymbol";
import { StudioPreferences } from "./studioPreferences";
import { studioInputRules } from "./studioInputRules";
import { manuscriptImage } from "./manuscriptImage";
import "./ManuscriptEditor.css";

type Props = { preferences: StudioPreferences; project: WritingProject; section: WritingSection; onEditorReady: (editor: Editor | null) => void; onOpenImages: () => void; onChange: (content: WritingContent, words: number) => void };

const PLACEHOLDERS: Partial<Record<WritingSectionKind, string>> = {
  poem: "Two roads diverged in a yellow wood,\nAnd sorry I could not travel both…\n— Robert Frost",
  chapter: "Call me Ishmael. — Herman Melville",
  scene: "Where are we, and what changes before this scene ends?",
  section: "Start with the thought that refuses to leave you alone…",
  part: "Name the movement this part of the book is making…",
  dedication: "For…",
  epigraph: "“There is no charm equal to tenderness of heart.” — Jane Austen",
  foreword: "Tell the reader why this book matters now…",
  preface: "Begin with how this book came to be…",
  introduction: "Invite the reader into the question at the heart of the book…",
  acknowledgements: "Begin with the people who made the work possible…",
  appendix: "Add the material that belongs beside the book, not inside its argument…",
  notes: "Add the first note…",
  "author-bio": "Write the life behind the name…",
  "half-title": "The title, and nothing else…",
  "title-page": "Title · subtitle · author",
  copyright: "Edition, rights and publication details…",
};

export function ManuscriptEditor({ project, section, onChange, preferences, onEditorReady, onOpenImages }: Props) {
  const projectRef = useRef(project);
  projectRef.current = project;
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;
  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [StarterKit, manuscriptImage(() => projectRef.current), studioInputRules(() => preferencesRef.current), Placeholder.configure({ placeholder: PLACEHOLDERS[section.kind] ?? "There was something here worth beginning…" })],
    content: section.content,
    editorProps: { attributes: { class: "manuscript-prose", spellcheck: String(preferences.spellcheck), autocorrect: "off", autocapitalize: "off", lang: project.language } },
    onUpdate: ({ editor: activeEditor }) => {
      const words = activeEditor.getText().trim().split(/\s+/).filter(Boolean).length;
      changeRef.current(activeEditor.getJSON() as WritingContent, words);
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.commands.setContent(section.content, { emitUpdate: false });
    editor.commands.focus("start");
  }, [editor, section.id]);

  useEffect(() => {
    editor?.setOptions({ editorProps: { attributes: {
      class: "manuscript-prose", spellcheck: String(preferences.spellcheck),
      autocorrect: "off", autocapitalize: "off", lang: project.language,
    } } });
  }, [editor, preferences.spellcheck, project.language]);

  useEffect(() => {
    onEditorReady(editor);
    return () => onEditorReady(null);
  }, [editor, onEditorReady]);

  if (!editor) return <div className="manuscript-editor-loading">Preparing the page…</div>;

  const textStyle = sectionTextStyle(project, section);
  const editorStyle = manuscriptStyle(project, section);

  return <section className={`manuscript-editor-shell ${textStyle.dropCap.enabled ? "drop-cap-enabled" : ""} ${textStyle.flushFirstParagraph ? "flush-first-paragraph" : ""}`} style={editorStyle}>
    <div className="manuscript-toolbar" aria-label="Text formatting">
      <button className={editor.isActive("bold") ? "active" : ""} onClick={() => editor.chain().focus().toggleBold().run()} aria-label="Bold"><b>B</b></button>
      <button className={editor.isActive("italic") ? "active" : ""} onClick={() => editor.chain().focus().toggleItalic().run()} aria-label="Italic"><i>I</i></button>
      <span />
      <button className={editor.isActive("heading", { level: 2 }) ? "active" : ""} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>Heading</button>
      <button className={editor.isActive("blockquote") ? "active" : ""} onClick={() => editor.chain().focus().toggleBlockquote().run()}>Quote</button>
      <button className={editor.isActive("bulletList") ? "active" : ""} onClick={() => editor.chain().focus().toggleBulletList().run()}>List</button>
      <button onClick={onOpenImages} aria-label="Insert image">Image</button>
      <InsertSymbol editor={editor} />
      <span />
      <button disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()} aria-label="Undo">↶</button>
      <button disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()} aria-label="Redo">↷</button>
    </div>
    <div className="manuscript-paper"><EditorContent editor={editor} /></div>
  </section>;
}
