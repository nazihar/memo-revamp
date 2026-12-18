import { useNumberCheck } from './number-check'

/** The check on the register's page: the button, and the sentence under it. */
export function NumberCheck({ forumId }: { forumId: string }) {
  const { button, words } = useNumberCheck(forumId)
  return (
    <div className="flex flex-col gap-2">
      {button}
      <div role="status" className="text-sm">
        {words.map((w) => (
          <p key={w}>{w}</p>
        ))}
      </div>
    </div>
  )
}
