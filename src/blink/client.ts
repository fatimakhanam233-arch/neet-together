import { createClient } from '@blinkdotnew/sdk'

export const blink = createClient({
  projectId: import.meta.env.VITE_BLINK_PROJECT_ID || 'neet-together-4asblsmi',
  publishableKey: import.meta.env.VITE_BLINK_PUBLISHABLE_KEY || 'blnk_pk_INjxLdH3kpx1JMsse1GERYBZMm5xKSei',
  authRequired: false,
  auth: { mode: 'managed' },
})
