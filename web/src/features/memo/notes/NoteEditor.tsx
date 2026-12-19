import Mention from '@tiptap/extension-mention'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import type { SuggestionKeyDownProps, SuggestionProps } from '@tiptap/suggestion'
import { Bold, Italic, Link2, List, ListOrdered, AtSign } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { searchDirectory } from '@/api/generated/sdk.gen'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field'
import { all, formatFormError, required, webAddress } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { MAX_TEXT, plainText, toNoteDoc, type NoteDoc } from './note-doc'

const m = defineMessages({
  toolbar: { id: 'memo.notes.toolbar', defaultMessage: 'Formatting' },
  bold: { id: 'memo.notes.bold', defaultMessage: 'Bold' },
  italic: { id: 'memo.notes.italic', defaultMessage: 'Italic' },
  bullets: { id: 'memo.notes.bullets', defaultMessage: 'Bulleted list' },
  numbers: { id: 'memo.notes.numbers', defaultMessage: 'Numbered list' },
  link: { id: 'memo.notes.link', defaultMessage: 'Link' },
  linkPrompt: { id: 'memo.notes.linkPrompt', defaultMessage: 'Web address (https://…)' },
  linkApply: { id: 'memo.notes.linkApply', defaultMessage: 'Add link' },
  mention: { id: 'memo.notes.mention', defaultMessage: 'Mention someone' },
  people: { id: 'memo.notes.people', defaultMessage: 'People' },
  noPeople: { id: 'memo.notes.noPeople', defaultMessage: 'Type at least two letters of a name.' },
})

const mv = defineMessages<{
  count: { count: number; max: number }
}>({
  count: { id: 'memo.notes.count', defaultMessage: '{count, number} / {max, number}' },
})

interface Person {
  id: string
  label: string
}

interface Picking {
  items: Person[]
  index: number
  command: (p: { id: string; label: string }) => void
}

/**
 * The note editor (ADR-0049): Tiptap with exactly the `noteDoc/v1` nodes, no injected styles (our CSP has no inline
 * styles; the core rules are in our stylesheet), `https:` links only, and mentions picked from the directory through
 * an ARIA listbox. [onChange] gets the note as `noteDoc/v1`.
 */
export default function NoteEditor({
  initial,
  label,
  onChange,
  autoFocus = false,
  control,
  placeholder,
}: {
  initial?: NoteDoc
  label: string
  onChange: (doc: NoteDoc) => void
  autoFocus?: boolean
  /** A kit `Field`'s wiring (its hint and error, invalid, required) when the editor is a form's field (E05 T8). */
  control?: { describedBy?: string; invalid?: boolean; required?: boolean }
  /** Shown while the note is empty (the `MemoDialogs` board's hints), and read out as the box's placeholder. */
  placeholder?: string
}) {
  const intl = useIntl()
  const listId = useId()
  const [picking, setPicking] = useState<Picking | undefined>()
  const pickingRef = useRef<Picking | undefined>(undefined)
  const [linking, setLinking] = useState<string | undefined>()
  const [count, setCount] = useState(initial ? plainText(initial).length : 0)
  useEffect(() => {
    pickingRef.current = picking
  }, [picking])

  const editor = useEditor({
    injectCSS: false,
    autofocus: autoFocus,
    extensions: [
      StarterKit.configure({
        heading: false,
        blockquote: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        strike: false,
        underline: false,
        dropcursor: false,
        gapcursor: false,
        trailingNode: false,
        link: {
          openOnClick: false,
          autolink: true,
          protocols: ['https'],
          defaultProtocol: 'https',
          isAllowedUri: (url) => url.startsWith('https://'),
          HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' },
        },
      }),
      Mention.configure({
        HTMLAttributes: { class: 'rounded bg-muted px-1 font-medium' },
        renderText: ({ node }) => `@${String(node.attrs.label)}`,
        suggestion: {
          char: '@',
          // Names have spaces: "@Head of Cr" keeps searching.
          allowSpaces: true,
          items: async ({ query }) => {
            if (query.trim().length < 2) return []
            const found = await searchDirectory({ query: { q: query, kind: ['user'], limit: 8 } })
            return (found.data?.users ?? []).map((u) => ({ id: u.person.id, label: u.person.displayName }))
          },
          render: () => ({
            onStart: (props: SuggestionProps<Person>) => {
              setPicking({ items: props.items, index: 0, command: props.command })
            },
            onUpdate: (props: SuggestionProps<Person>) => {
              setPicking({ items: props.items, index: 0, command: props.command })
            },
            onKeyDown: ({ event }: SuggestionKeyDownProps) => pick(event),
            onExit: () => {
              setPicking(undefined)
            },
          }),
        },
      }),
    ],
    content: initial,
    editorProps: {
      attributes: {
        'aria-label': label,
        'aria-multiline': 'true',
        role: 'textbox',
        // useEditor applies changed options on the next render, so an error found on submit reaches the editor.
        ...(control?.describedBy ? { 'aria-describedby': control.describedBy } : {}),
        ...(control?.invalid ? { 'aria-invalid': 'true' } : {}),
        ...(control?.required ? { 'aria-required': 'true' } : {}),
        ...(placeholder ? { 'aria-placeholder': placeholder } : {}),
        class:
          'ProseMirror min-h-28 rounded-md border px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring aria-invalid:border-destructive',
      },
    },
    onUpdate: ({ editor: e }) => {
      const doc = toNoteDoc(e.getJSON())
      setCount(plainText(doc).length)
      onChange(doc)
    },
  })

  /** Arrow keys move through the people found, Enter picks, Escape closes; other keys type. */
  function pick(event: KeyboardEvent): boolean {
    const current = pickingRef.current
    if (!current || current.items.length === 0) return false
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const step = event.key === 'ArrowDown' ? 1 : -1
      setPicking({ ...current, index: (current.index + step + current.items.length) % current.items.length })
      return true
    }
    if (event.key === 'Enter') {
      const chosen = current.items[current.index]
      if (chosen) current.command({ id: chosen.id, label: chosen.label })
      return true
    }
    if (event.key === 'Escape') {
      setPicking(undefined)
      return true
    }
    return false
  }

  useEffect(
    () => () => {
      editor.destroy()
    },
    [editor],
  )

  return (
    <div className="flex flex-col gap-2">
      <Toolbar
        editor={editor}
        onLink={() => {
          setLinking((editor.getAttributes('link').href as string | undefined) ?? 'https://')
        }}
      />
      {linking !== undefined ? (
        <LinkEntry
          initial={linking}
          onApply={(href) => {
            editor.chain().focus().extendMarkRange('link').setLink({ href }).run()
            setLinking(undefined)
          }}
        />
      ) : null}
      <div className="relative">
        <EditorContent
          editor={editor}
          aria-controls={picking ? listId : undefined}
          aria-expanded={picking ? true : undefined}
        />
        {placeholder && editor.isEmpty ? (
          <p
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-px top-px px-3 py-2 text-sm text-muted-foreground"
          >
            {placeholder}
          </p>
        ) : null}
        {picking ? (
          <ul
            id={listId}
            role="listbox"
            aria-label={intl.formatMessage(m.people)}
            className="absolute inset-x-0 top-full z-10 mt-1 max-h-48 overflow-auto rounded-md border bg-popover shadow"
          >
            {picking.items.length === 0 ? (
              <li className="px-3 py-2 text-sm text-muted-foreground">{intl.formatMessage(m.noPeople)}</li>
            ) : (
              picking.items.map((p, i) => (
                <li
                  key={p.id}
                  role="option"
                  aria-selected={i === picking.index}
                  className={cn('cursor-pointer px-3 py-2 text-sm', i === picking.index && 'bg-accent')}
                  onMouseDown={(e) => {
                    e.preventDefault()
                    picking.command({ id: p.id, label: p.label })
                  }}
                >
                  {p.label}
                </li>
              ))
            )}
          </ul>
        ) : null}
      </div>
      {/* A plain count: the limit is the form's rule, said under the field on submit (owner feedback 2026-12-19). */}
      <p className="text-end text-xs text-muted-foreground" aria-live="polite">
        {intl.formatMessage(mv.count, { count, max: MAX_TEXT })}
      </p>
    </div>
  )
}

/** The link's address: an https web address, or "Required." (the kit's `webAddress`, owner feedback 2026-12-19). */
const checkLink = all(required, webAddress)

/**
 * The web address of a link (ADR-0049: `https:` only). Not a <form>: the editor sits inside a dialog's form, and a form
 * in a form is not valid HTML. Enter or "Add link" checks it like a form (the kit's words, re-checked as the person
 * types once tried); a valid address becomes the link.
 */
function LinkEntry({ initial, onApply }: { initial: string; onApply: (href: string) => void }) {
  const intl = useIntl()
  const errorId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState(initial)
  const [tried, setTried] = useState(false)
  useEffect(() => {
    input.current?.focus()
  }, [])
  const problem = tried ? formatFormError(intl, checkLink({ value })) : undefined
  const apply = () => {
    setTried(true)
    if (checkLink({ value })) {
      input.current?.focus()
      return
    }
    onApply(value.trim())
  }
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex gap-2">
        <Input
          ref={input}
          aria-label={intl.formatMessage(m.linkPrompt)}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? errorId : undefined}
          className="flex-1"
          inputMode="url"
          dir="ltr"
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
          }}
          onKeyDown={(e) => {
            // Enter adds the link here; it must not submit the dialog's form around the editor.
            if (e.key === 'Enter') {
              e.preventDefault()
              apply()
            }
          }}
        />
        <Button type="button" variant="outline" onClick={apply}>
          {intl.formatMessage(m.linkApply)}
        </Button>
      </div>
      <FieldError id={errorId}>{problem}</FieldError>
    </div>
  )
}

function Toolbar({ editor, onLink }: { editor: Editor | null; onLink: () => void }) {
  const intl = useIntl()
  const button = (pressed: boolean, label: string, icon: React.ReactNode, run: () => void) => (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className={cn('rounded p-1.5 hover:bg-accent', pressed && 'bg-accent')}
      onClick={run}
      disabled={!editor}
    >
      {icon}
    </button>
  )
  return (
    <div role="toolbar" aria-label={intl.formatMessage(m.toolbar)} className="flex flex-wrap gap-1">
      {button(
        editor?.isActive('bold') ?? false,
        intl.formatMessage(m.bold),
        <Bold className="size-4" aria-hidden="true" />,
        () => editor?.chain().focus().toggleBold().run(),
      )}
      {button(
        editor?.isActive('italic') ?? false,
        intl.formatMessage(m.italic),
        <Italic className="size-4" aria-hidden="true" />,
        () => editor?.chain().focus().toggleItalic().run(),
      )}
      {button(
        editor?.isActive('bulletList') ?? false,
        intl.formatMessage(m.bullets),
        <List className="size-4" aria-hidden="true" />,
        () => editor?.chain().focus().toggleBulletList().run(),
      )}
      {button(
        editor?.isActive('orderedList') ?? false,
        intl.formatMessage(m.numbers),
        <ListOrdered className="size-4" aria-hidden="true" />,
        () => editor?.chain().focus().toggleOrderedList().run(),
      )}
      {button(
        editor?.isActive('link') ?? false,
        intl.formatMessage(m.link),
        <Link2 className="size-4" aria-hidden="true" />,
        onLink,
      )}
      {button(false, intl.formatMessage(m.mention), <AtSign className="size-4" aria-hidden="true" />, () =>
        editor?.chain().focus().insertContent('@').run(),
      )}
    </div>
  )
}
