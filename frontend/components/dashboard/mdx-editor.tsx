"use client"

import "@mdxeditor/editor/style.css"
import {
  MDXEditor,
  headingsPlugin,
  listsPlugin,
  quotePlugin,
  codeBlockPlugin,
  codeMirrorPlugin,
  thematicBreakPlugin,
  markdownShortcutPlugin,
  tablePlugin,
  linkPlugin,
  linkDialogPlugin,
  imagePlugin,
  diffSourcePlugin,
  toolbarPlugin,
  UndoRedo,
  BoldItalicUnderlineToggles,
  StrikeThroughSupSubToggles,
  CodeToggle,
  BlockTypeSelect,
  ListsToggle,
  CreateLink,
  InsertTable,
  InsertImage,
  InsertCodeBlock,
  DiffSourceToggleWrapper,
  Separator,
} from "@mdxeditor/editor"
import { useEffect, useRef, useState } from "react"
import { useTheme } from "next-themes"
import { basicDark } from "cm6-theme-basic-dark"
import { MAX_TITLE_LENGTH } from "@/lib/data/notes"

interface Props {
  /** Title and text are only read when the editor starts. */
  title: string
  markdown: string
  focusTitle: boolean
  onChangeTitle: (value: string) => void
  onChange: (value: string) => void
}

const desktopButtons = (
  <>
    <UndoRedo />
    <Separator />
    <BlockTypeSelect />
    <Separator />
    <BoldItalicUnderlineToggles />
    <StrikeThroughSupSubToggles />
    <Separator />
    <CodeToggle />
    <InsertCodeBlock />
    <Separator />
    <ListsToggle />
    <Separator />
    <CreateLink />
    <Separator />
    <InsertImage />
    <InsertTable />
  </>
)

const mobileButtons = (
  <>
    <UndoRedo />
    <Separator />
    <BoldItalicUnderlineToggles />
    <Separator />
    <ListsToggle />
    <Separator />
    <CreateLink />
    <Separator />
    <InsertTable />
  </>
)

function ToolbarRow() {
  const [isDesktop, setIsDesktop] = useState(false)

  useEffect(() => {
    const check = () => setIsDesktop(window.innerWidth >= 768)
    check()
    window.addEventListener("resize", check)
    return () => window.removeEventListener("resize", check)
  }, [])

  useEffect(() => {
    const html = document.documentElement
    const sync = () =>
      document.body.classList.toggle(
        "dark-theme",
        html.classList.contains("dark")
      )
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(html, { attributeFilter: ["class"] })
    return () => {
      observer.disconnect()
      document.body.classList.remove("dark-theme")
    }
  }, [])

  return (
    <div className="flex flex-wrap items-center gap-0.5 border-b border-border px-2 py-1">
      {isDesktop ? (
        <DiffSourceToggleWrapper options={["rich-text", "source"]}>
          {desktopButtons}
        </DiffSourceToggleWrapper>
      ) : (
        // Source mode is the only way to edit text the rich editor cannot show.
        <DiffSourceToggleWrapper options={["rich-text", "source"]}>
          {mobileButtons}
        </DiffSourceToggleWrapper>
      )}
    </div>
  )
}

/** The title, the toolbar and the text. It saves nothing itself. */
export default function MdxEditor({
  title,
  markdown,
  focusTitle,
  onChangeTitle,
  onChange,
}: Props) {
  const { resolvedTheme } = useTheme()
  const isDark = resolvedTheme === "dark"
  const hasInteracted = useRef(false)
  const onInteract = () => {
    hasInteracted.current = true
  }

  // On opening a note, the editor rewrites its Markdown and reports that as a
  // change marked "normalizing". That must not save the note. The mark alone
  // is not enough: it also stays on for real edits, for example in source mode
  // after a parse error, so it only counts until the user does something.
  function handleChange(value: string, normalizing: boolean) {
    if (normalizing && !hasInteracted.current) return
    onChange(value)
  }

  return (
    <div
      className="contents"
      onKeyDownCapture={onInteract}
      onPointerDownCapture={onInteract}
      onPasteCapture={onInteract}
      onDropCapture={onInteract}
      onInputCapture={onInteract}
    >
      <MDXEditor
        key={isDark ? "dark" : "light"}
        markdown={markdown}
        onChange={handleChange}
        className={isDark ? "dark-theme" : "light-theme"}
        plugins={[
          headingsPlugin(),
          listsPlugin(),
          quotePlugin(),
          thematicBreakPlugin(),
          markdownShortcutPlugin(),
          tablePlugin(),
          linkPlugin(),
          linkDialogPlugin(),
          imagePlugin(),
          diffSourcePlugin(),
          codeBlockPlugin({ defaultCodeBlockLanguage: "" }),
          codeMirrorPlugin({
            codeMirrorExtensions: isDark ? [basicDark] : [],
            codeBlockLanguages: {
              js: "JavaScript",
              ts: "TypeScript",
              py: "Python",
              css: "CSS",
              html: "HTML",
              json: "JSON",
              "": "Plain text",
            },
          }),
          toolbarPlugin({
            toolbarClassName:
              "flex-col !items-stretch gap-0 !p-0 !bg-background",
            toolbarContents: () => (
              <div className="w-full">
                <input
                  onChange={(e) => onChangeTitle(e.target.value)}
                  className="w-full border-b border-border bg-transparent px-8 py-4 text-2xl font-semibold text-foreground outline-none placeholder:text-muted-foreground"
                  defaultValue={title}
                  maxLength={MAX_TITLE_LENGTH}
                  autoFocus={focusTitle}
                  aria-label="Title"
                  placeholder="Untitled"
                />
                <ToolbarRow />
              </div>
            ),
          }),
        ]}
        contentEditableClassName="prose dark:prose-invert max-w-none outline-none px-8 py-4 text-sm min-h-[70vh] [&_*]:leading-snug [&_p]:my-1.5 [&_li]:my-0.5"
      />
    </div>
  )
}
