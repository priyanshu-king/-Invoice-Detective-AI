import { Monitor, Moon, Sun } from 'lucide-react'
import { type ThemePreference, useTheme } from '../../context/ThemeContext'

const OPTIONS: { id: ThemePreference; label: string; icon: typeof Sun }[] = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'Auto', icon: Monitor },
]

export function ThemeToggle() {
  const { preference, setPreference } = useTheme()

  return (
    <div className="theme-toggle" role="group" aria-label="Color theme">
      {OPTIONS.map(({ id, label, icon: Icon }) => {
        const active = preference === id
        return (
          <button
            key={id}
            type="button"
            className={`theme-toggle-btn${active ? ' active' : ''}`}
            aria-pressed={active}
            aria-label={`Switch theme to ${label}`}
            title={`${label} theme`}
            onClick={() => setPreference(id)}
          >
            <Icon size={14} aria-hidden="true" />
            <span>{label}</span>
          </button>
        )
      })}
    </div>
  )
}
