import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderWithProviders } from '@/test/render'
import { createIntl } from 'react-intl'
import { Field, FieldError } from './field'
import {
  all,
  atLeast,
  atMost,
  between,
  email,
  formatFormError,
  notAfter,
  notBefore,
  required,
  webAddress,
  type FormError,
} from './form'
import { Input } from './input'

describe('Field', () => {
  it('labels the control and announces hint and error', () => {
    renderWithProviders(
      <Field label="Code" hint="2–10 letters" error="Already used" required>
        {(p) => <Input {...p} name="code" />}
      </Field>,
    )
    const input = screen.getByRole('textbox', { name: 'Code' })
    expect(input).toHaveAccessibleDescription('2–10 letters Already used')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toBeRequired()
  })

  it('an optional field without an error is not invalid', () => {
    renderWithProviders(
      <Field label="Description" optionalLabel="(optional)">
        {(p) => <Input {...p} />}
      </Field>,
    )
    const input = screen.getByRole('textbox', { name: 'Description (optional)' })
    expect(input).not.toHaveAttribute('aria-invalid')
    expect(input).not.toBeRequired()
  })
})

describe('one wording for every form (owner feedback 2026-12-19)', () => {
  const words = (error: FormError | undefined) => formatFormError(createIntl({ locale: 'en-GB' }), error)

  it('says "(optional)" after an optional field’s label, and nothing after a required one', () => {
    renderWithProviders(
      <>
        <Field label="Note" optional>
          {(p) => <Input {...p} />}
        </Field>
        <Field label="Title" optional required>
          {(p) => <Input {...p} />}
        </Field>
      </>,
    )
    expect(screen.getByRole('textbox', { name: 'Note (optional)' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Title' })).toBeRequired()
  })

  it('FieldError has Field’s error look and shows nothing without words', () => {
    const { container } = renderWithProviders(
      <>
        <FieldError id="rows-error">At least two members.</FieldError>
        <FieldError>{undefined}</FieldError>
      </>,
    )
    expect(screen.getByText('At least two members.')).toHaveClass('text-xs', 'font-medium', 'text-destructive')
    expect(container.querySelectorAll('[data-slot="field-error"]')).toHaveLength(1)
  })

  it('required, length and range say their short sentences', () => {
    expect(words(required({ value: '  ' }))).toBe('Required.')
    expect(words(required({ value: [] }))).toBe('Required.')
    expect(required({ value: 'x' })).toBeUndefined()
    expect(words(atMost(5)({ value: 'abcdef' }))).toBe('At most 5 characters.')
    expect(atMost(5)({ value: 'abcde' })).toBeUndefined()
    expect(words(atLeast(12)({ value: 'short' }))).toBe('At least 12 characters.')
    expect(atLeast(12)({ value: '' })).toBeUndefined()
    expect(words(between(0, 600)({ value: '601' }))).toBe('Between 0 and 600.')
    expect(words(between(1000, 5000)({ value: 1 }))).toBe('Between 1,000 and 5,000.')
  })

  it('email and web addresses', () => {
    expect(words(email({ value: 'someone@example' }))).toBe('Not an email address.')
    expect(email({ value: 'someone@example.org' })).toBeUndefined()
    expect(email({ value: '' })).toBeUndefined()
    expect(words(webAddress({ value: 'http://meet.example.org' }))).toBe('Not a web address. Start it with https://.')
    expect(words(webAddress({ value: 'meet' }))).toBe('Not a web address. Start it with https://.')
    expect(webAddress({ value: 'https://meet.example.org/abc' })).toBeUndefined()
  })

  it('dates before or after a day, which may be read when the check runs', () => {
    expect(words(notBefore('2026-12-01')({ value: '2026-11-30' }))).toBe('Must be on or after 1 Dec 2026.')
    expect(notBefore('2026-12-01')({ value: '2026-12-01' })).toBeUndefined()
    expect(notBefore(() => undefined)({ value: '2020-01-01' })).toBeUndefined()
    expect(words(notAfter(() => '2026-12-31')({ value: '2027-01-01' }))).toBe('Must be on or before 31 Dec 2026.')
  })

  it('all() gives the first problem', () => {
    const check = all(required, atMost(3))
    expect(words(check({ value: '' }))).toBe('Required.')
    expect(words(check({ value: 'abcd' }))).toBe('At most 3 characters.')
    expect(check({ value: 'abc' })).toBeUndefined()
  })
})
