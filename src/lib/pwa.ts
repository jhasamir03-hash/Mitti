import { useSyncExternalStore } from 'react'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export type InstallPlatform = 'ios' | 'android' | 'desktop' | 'other'

let deferred: BeforeInstallPromptEvent | null = null
let installed = false
let platform: InstallPlatform = 'other'
let snapshot = '0|0|other'
const listeners = new Set<() => void>()

function detectPlatform(): InstallPlatform {
  if (typeof navigator === 'undefined') return 'other'
  const ua = navigator.userAgent
  if (/iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)) return 'ios'
  if (/Android/.test(ua)) return 'android'
  if (/Windows|Macintosh|Linux|CrOS/.test(ua)) return 'desktop'
  return 'other'
}

function isStandalone() {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

function emit() {
  snapshot = `${installed ? 1 : 0}|${deferred ? 1 : 0}|${platform}`
  for (const listener of listeners) listener()
}

if (typeof window !== 'undefined') {
  platform = detectPlatform()
  installed = isStandalone()
  emit()
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferred = event as BeforeInstallPromptEvent
    emit()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    installed = true
    emit()
  })
  window.matchMedia('(display-mode: standalone)').addEventListener('change', () => {
    installed = isStandalone()
    emit()
  })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useInstallState() {
  const raw = useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => '0|0|other',
  )
  const [done, prompt, kind] = raw.split('|')
  return { installed: done === '1', canPrompt: prompt === '1', platform: kind as InstallPlatform }
}

// Returns null when the browser has no native prompt to show, so the caller can fall back to manual steps.
export async function promptInstall(): Promise<'accepted' | 'dismissed' | null> {
  const event = deferred
  if (!event) return null
  deferred = null
  try {
    await event.prompt()
    const { outcome } = await event.userChoice
    emit()
    return outcome
  } catch (err) {
    console.error('[mitti] install prompt failed', err)
    emit()
    return null
  }
}

export function registerServiceWorker() {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  const start = () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((err: unknown) => {
      console.error('[mitti] service worker register failed', err)
    })
  }
  if (document.readyState === 'complete') start()
  else window.addEventListener('load', start, { once: true })
}
