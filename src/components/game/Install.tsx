import { Download, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { promptInstall, useInstallState, type InstallPlatform } from '@/lib/pwa'

const STEPS: Record<InstallPlatform, string[]> = {
  ios: [
    'Safari mein neeche Share button dabao',
    "'Add to Home Screen' chuno",
    "'Add' dabao — Mitti home screen par aa jayegi",
  ],
  android: [
    'Chrome ka menu (teen dots) kholo',
    "'Install app' ya 'Add to Home screen' dabao",
    "'Install' dabao — Mitti ek app ki tarah khulegi",
  ],
  desktop: [
    'Address bar ke daayein taraf install icon dabao',
    "Ya browser menu se 'Install Mitti' chuno",
    'Install ke baad Mitti offline bhi chalegi',
  ],
  other: [
    'Browser ka menu kholo',
    "'Install app' ya 'Add to Home screen' dhoondo",
    'Confirm karo — Mitti ek app ki tarah khulegi',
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
          <button ref={close} className="install-close" onClick={() => setHelp(false)} aria-label="Band karo">
            <X aria-hidden="true" />
          </button>
          <h2 id="install-title">Mitti ko download karo</h2>
          <p>App ki tarah install karo — home screen se ek tap mein kholo, internet ke bina bhi khelo.</p>
          <ol>
            {STEPS[platform].map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <button className="big" onClick={() => setHelp(false)}>
            Samajh gaya
          </button>
        </div>
      )}
    </>
  )
}
