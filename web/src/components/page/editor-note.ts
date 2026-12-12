import { useState } from 'react'
import { PREFERENCE_KEYS, readPreference, writePreference } from '@/lib/preferences'

/** Whether this browser's person has put the note on saving away ("Got it"); kept in Web Storage, one flag. */
export function useEditorNote() {
  const [hidden, setHidden] = useState(() => readPreference(PREFERENCE_KEYS.editorNote) === 'hidden')
  return {
    hidden,
    hide: () => {
      writePreference(PREFERENCE_KEYS.editorNote, 'hidden')
      setHidden(true)
    },
  }
}
