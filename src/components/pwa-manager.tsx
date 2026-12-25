import { useEffect } from 'react'
import { registerServiceWorker } from '@/lib/pwa'

export function PwaManager() {
  useEffect(() => {
    registerServiceWorker()
  }, [])

  return null
}
