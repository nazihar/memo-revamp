import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { renderRoute } from '@/test/render'

/**
 * The pages about one object that had their own empty or a bare error for an address that is not there (redesign E10
 * T2, `design.md §3` item 11): each now reads like the memo's "not found or not yours to see" (`MissingState` through
 * `pageStateFor`), with a link back to its list, whether the server answers 404 or 403.
 */
const notFound = () =>
  HttpResponse.json(
    { type: 'about:blank', title: 'Not Found', status: 404, correlationId: 'c0ffee00' },
    { status: 404, headers: { 'Content-Type': 'application/problem+json' } },
  )
const refused = () =>
  HttpResponse.json(
    { type: 'about:blank', title: 'Forbidden', status: 403 },
    { status: 403, headers: { 'Content-Type': 'application/problem+json' } },
  )

const PERMISSIONS = [
  'authz.roles.manage',
  'identity.users.manage',
  'forum.types.manage',
  'forums.manage',
  'memo.types.manage',
  'workflow.definitions.manage',
  'memo.import',
]

const PAGES = [
  {
    address: '/admin/users/u-gone',
    reads: ['/api/v1/admin/users/u-gone', '/api/v1/admin/users/u-gone/assignments'],
    title: 'This user does not exist, or you may not see them.',
    link: { name: 'Go to Users', href: '/admin/users' },
  },
  {
    address: '/committees/f-gone',
    reads: ['/api/v1/forums/f-gone'],
    title: 'This committee does not exist, or you may not see it.',
    link: { name: 'Go to Committees', href: '/committees' },
  },
  {
    address: '/meetings/m-gone',
    reads: ['/api/v1/meetings/m-gone'],
    title: 'This meeting does not exist, or you may not see it.',
    link: { name: 'Go to My meetings', href: '/me/meetings' },
  },
  {
    address: '/admin/committee-types/t-gone',
    reads: ['/api/v1/admin/forum-types/t-gone', '/api/v1/admin/forum-types/t-gone/versions'],
    title: 'This committee type does not exist, or you may not see it.',
    link: { name: 'Go to Committee types', href: '/admin/committee-types' },
  },
  {
    address: '/admin/memo-types/t-gone',
    reads: ['/api/v1/admin/memo-types/t-gone/versions'],
    title: 'This memo type does not exist, or you may not see it.',
    link: { name: 'Go to Memo types', href: '/admin/memo-types' },
  },
  {
    address: '/admin/imports/b-gone',
    reads: ['/api/v1/admin/imports/b-gone'],
    title: 'This batch does not exist, or it is not yours to see.',
    link: { name: 'Go to Import legacy memos', href: '/admin/imports' },
  },
  {
    address: '/admin/workflows/gone',
    reads: ['/api/v1/admin/workflow-definitions/gone'],
    title: 'This workflow does not exist.',
    link: { name: 'Go to Workflows', href: '/admin/workflows' },
  },
] as const

describe('an object that is not there, or not the viewer’s to see (E10 T2)', () => {
  for (const page of PAGES) {
    for (const [answer, respond] of [
      ['404', notFound],
      ['403', refused],
    ] as const) {
      it(`${page.address} on a ${answer}: the page's own sentence and the way back to its list`, async () => {
        server.use(
          sessionHandler(signedInSession(true)),
          accessHandler(PERMISSIONS),
          csrfHandler(),
          // The memo types' list answers without the one asked for: that type is not there either.
          http.get(`${API_ORIGIN}/api/v1/admin/memo-types`, () => HttpResponse.json([])),
          ...page.reads.map((read) => http.get(`${API_ORIGIN}${read}`, respond)),
        )
        const { router } = renderRoute(page.address)
        expect(await screen.findByRole('heading', { level: 1, name: page.title }, { timeout: 10_000 })).toBeVisible()
        expect(screen.getByRole('link', { name: page.link.name })).toHaveAttribute('href', page.link.href)
        expect(screen.queryByText('Something went wrong')).not.toBeInTheDocument()
        expect(router.state.location.pathname).toBe(page.address)
      }, 20_000)
    }
  }
})
