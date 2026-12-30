import { useQuery } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { listUserAppDevicesOptions } from '@/api/generated/@tanstack/react-query.gen'
import { removeUserAppDevice } from '@/api/generated/sdk.gen'
import { AppDevicesTable } from '@/features/app-devices/AppDevicesTable'
import { dm } from '@/features/app-devices/messages'
import { useWithStepUp } from '@/features/auth/step-up-context'

/** A person's phones and tablets on their page, so an administrator can remove a lost one (phase 6 E01, board 6). */
export function UserAppDevices({ userId }: { userId: string }) {
  const intl = useIntl()
  const withStepUp = useWithStepUp()
  const devices = useQuery(listUserAppDevicesOptions({ path: { id: userId } }))
  const title = intl.formatMessage(dm.theirs)
  return (
    <section aria-labelledby="user-app-devices" className="mt-6">
      <h2 id="user-app-devices" className="mb-2 text-base font-semibold">
        {title}
      </h2>
      <AppDevicesTable
        caption={title}
        devices={devices}
        confirmLead={intl.formatMessage(dm.removeLeadTheirs)}
        bordered
        remove={(deviceId) =>
          withStepUp(() => removeUserAppDevice({ path: { id: userId, deviceId }, throwOnError: true }))
        }
      />
    </section>
  )
}
