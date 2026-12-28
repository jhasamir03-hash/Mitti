import { Download, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { promptInstall, useInstallState, type InstallPlatform } from '@/lib/pwa'

const STEPS: Record<InstallPlatform, string[]> = {
  ios: [
    'Tap the Share button at the bottom of Safari',
    "Choose 'Add to Home Screen'",
    "Tap 'Add' — Mitti will appear on your home screen",
  ],
  android: [
    'Open the Chrome menu (three dots)',
    "Tap 'Install app' or 'Add to Home screen'",
    "Tap 'Install' — Mitti will open like an app",
  ],
  desktop: [
    'Click the install icon on the right side of the address bar',
    "Or choose 'Install Mitti' from the browser menu",
    'Once installed, Mitti also works offline',
  ],
  other: [
    'Open the browser menu',
    "Find 'Install app' or 'Add to Home screen'",
    'Confirm — Mitti will open like an app',
  ],
}

export function InstallButton() {
  const { installed, platform } = useInstallState()
  const [help, setHelp] = useState(false)
  const close = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!help) return
    close.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setHelp(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [help])

  if (installed) return null

  const tap = async () => {
    const outcome = await promptInstall()
    if (outcome === null) setHelp(true)
  }

  return (
    <>
      <button className="install" onClick={tap}>
        <Download aria-hidden="true" size={20} strokeWidth={2.6} />
        Download app
      </button>
      {help && (
        <div className="over install-help" role="dialog" aria-modal="true" aria-labelledby="install-title">
          <button ref={close} className="install-close" onClick={() => setHelp(false)} aria-label="Close">
            <X aria-hidden="true" />
          </button>
          <h2 id="install-title">Download Mitti</h2>
          <p>Install it like an app — open it from your home screen with one tap, and play even without internet.</p>
          <ol>
            {STEPS[platform].map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <button className="big" onClick={() => setHelp(false)}>
            Got it
          </button>
        </div>
      )}
    </>
  )
}
