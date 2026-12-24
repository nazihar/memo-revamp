import './styles/index.css'
import { CSPProvider } from '@base-ui/react/csp-provider'
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createRouter, RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { getPlatformSessionQueryKey, getSessionQueryKey } from './api/generated/@tanstack/react-query.gen'
import { configureHttp, csrfToken, isPlatformPath, isProblem } from './api/http'
import { IconTips } from '@/components/ui/icon-tips'
import { refreshSummaryOnChanges } from './features/inbox/summary-refresh'
import { signalSessionEnded, unauthorizedAction } from './components/shell/signed-out'
import { LocaleProvider } from './i18n/LocaleProvider'
import { routeTree } from './routeTree.gen'
import { ThemeProvider } from './theme/ThemeProvider'

configureHttp()

/**
 * A 401 `session-ended` (the session behind the cookie ended mid-task: idle or absolute timeout, signed out elsewhere)
 * shows "You were signed out" once, over the page (redesign E03 T6, `SignedOutDialog`). Any other 401 drops the cached
 * session and goes to sign-in, back to this page afterwards; on the operator console, to the console's sign-in. Wrong
 * credentials and step-up prompts are handled in place.
 */
function onApiError(error: unknown) {
  const action = unauthorizedAction(error)
  if (action === 'sessionEnded') {
    signalSessionEnded()
  } else if (action === 'signIn' && isPlatformPath()) {
    void queryClient.invalidateQueries({ queryKey: getPlatformSessionQueryKey() })
    void router.navigate({ to: '/platform/login' })
  } else if (action === 'signIn') {
    void queryClient.invalidateQueries({ queryKey: getSessionQueryKey() })
    void router.navigate({ to: '/login', search: { next: window.location.pathname } })
  }
}

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: onApiError }),
  mutationCache: new MutationCache({ onError: onApiError }),
  defaultOptions: {
    // Client errors (4xx) will not change on a retry; network and server errors may.
    queries: {
      staleTime: 5_000,
      retry: (count, error) => count < 1 && !(isProblem(error) && (error.status ?? 500) < 500),
    },
  },
})

// Any change may move the Inbox's figures (the sidebar badge, Home): the summary is read again (E04 design §5).
refreshSummaryOnChanges(queryClient)

const router = createRouter({ routeTree, context: { queryClient }, defaultPreload: 'intent' })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

const root = document.getElementById('root')
if (!root) throw new Error('#root element missing from index.html')

const render = () => {
  createRoot(root).render(
    <StrictMode>
      {/* Strict CSP (style-src 'self'): Base UI renders no <style> elements; their rules are in index.css (ADR-0071). */}
      <CSPProvider disableStyleElements>
        <ThemeProvider>
          <LocaleProvider>
            <QueryClientProvider client={queryClient}>
              <RouterProvider router={router} />
              <IconTips />
            </QueryClientProvider>
          </LocaleProvider>
        </ThemeProvider>
      </CSPProvider>
    </StrictMode>,
  )
}

// The server gives every request without the CSRF cookie a new token, so on a first visit the app's first requests
// would race to set it (a mutation could go out with a token another response had just replaced). Fetch it once first;
// render regardless if the backend cannot be reached.
void csrfToken()
  .catch(() => undefined)
  .finally(render)
