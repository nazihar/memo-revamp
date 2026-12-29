import { useEffect, useState } from 'react'

/** The time, moving on every [everyMs]: "Starts in 15 minutes" counts down and gives way without a reload. */
export function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now())
    }, everyMs)
    return () => {
      clearInterval(timer)
    }
  }, [everyMs])
  return now
}
