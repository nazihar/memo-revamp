import { createIntl } from 'react-intl'
import { describe, expect, it } from 'vitest'
import { attributeLabel, describeCondition } from './condition-words'

const intl = createIntl({ locale: 'en', messages: {}, onError: () => undefined })
const labels = { 'level:2': 'Confidential', t1: 'Credit proposal', t2: 'Purchase' }
const words = (text: string) => describeCondition(intl, labels, text)

describe('conditions in words (feature updates, item 20)', () => {
  it('names the level, the memo type and the field', () => {
    expect(words('item.classificationRank >= 2')).toBe('Classification is at least Confidential')
    expect(words('item.memoTypeId == "t1"')).toBe('Memo type is Credit proposal')
    expect(words('item.memoTypeId in ["t1", "t2"]')).toBe('Memo type is one of Credit proposal or Purchase')
    expect(words('item.amount >= 5000000.0')).toBe('Amount is at least 5,000,000')
    expect(words('item.secured == true || item.sector != "Export"')).toBe('Secured is Yes or Sector is not Export')
    expect(attributeLabel(intl, 'facilityAmount')).toBe('Facility amount')
  })

  it('reads an amount and its currency as one, only when both are required', () => {
    expect(words('item.amount >= 5000000.0 && item.amountCurrency == "BDT"')).toBe('Amount is at least BDT 5,000,000')
    expect(words('item.amount >= 5.5 || item.amountCurrency == "BDT"')).toBe(
      'Amount is at least 5.5 or Amount currency is BDT',
    )
  })

  it('says so when a level or a memo type is gone or not chosen, and leaves the rest as written', () => {
    expect(words('item.classificationRank == 7')).toBe('Classification is Level 7')
    expect(words('item.memoTypeId == ""')).toBe('Memo type is not chosen yet')
    expect(words('item.memoTypeId == "t9"')).toBe('Memo type is t9')
    expect(words('size(item.tags) > 0')).toBeUndefined()
  })
})
