import React, { useEffect, useState } from 'react'
import { Lock, LogOut, ShieldAlert, Delete, CheckCircle2, Loader2 } from 'lucide-react'
import { supabase } from '@/config/supabase'
import { User } from '@/types'
import logger from '@/utils/logger'

interface InactivityLockModalProps {
  isOpen: boolean
  currentUser: User | null
  onUnlock: () => void
  onLogout: () => Promise<void> | void
}

const MAX_ATTEMPTS = 5
const COOLDOWN_SECONDS = 15

export const InactivityLockModal: React.FC<InactivityLockModalProps> = ({
  isOpen,
  currentUser,
  onUnlock,
  onLogout,
}) => {
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [noPinConfigured, setNoPinConfigured] = useState(false)
  const [failedAttempts, setFailedAttempts] = useState(0)
  const [cooldownLeft, setCooldownLeft] = useState(0)

  useEffect(() => {
    if (!isOpen) {
      setPin('')
      setError(null)
      setNoPinConfigured(false)
      return
    }
    logger.info('pos-lock', 'Terminal locked due to inactivity or manual lock')
  }, [isOpen])

  useEffect(() => {
    if (cooldownLeft <= 0) return
    const id = setInterval(() => {
      setCooldownLeft((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => clearInterval(id)
  }, [cooldownLeft])

  if (!isOpen || !currentUser) return null

  const handleDigit = (digit: string) => {
    if (verifying || cooldownLeft > 0) return
    if (pin.length >= 8) return
    setError(null)
    setPin((prev) => prev + digit)
  }

  const handleBackspace = () => {
    if (verifying) return
    setError(null)
    setPin((prev) => prev.slice(0, -1))
  }

  const handleVerify = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (verifying || cooldownLeft > 0) return

    const trimmed = pin.trim()
    if (!trimmed) {
      setError('Ingresa tu PIN para desbloquear')
      return
    }

    try {
      setVerifying(true)
      setError(null)

      const { data, error: queryError } = await supabase
        .from('users')
        .select('id, pin')
        .eq('id', currentUser.id)
        .maybeSingle()

      if (queryError) {
        // Fallback if 'pin' column does not exist in schema
        if (queryError.code === 'PGRST204' || queryError.message?.includes('pin')) {
          setNoPinConfigured(true)
          setPin('')
          return
        }
        throw queryError
      }

      const storedPin = typeof data?.pin === 'string' ? data.pin.trim() : ''
      if (!storedPin) {
        setNoPinConfigured(true)
        setPin('')
        return
      }

      if (storedPin === trimmed) {
        setPin('')
        setFailedAttempts(0)
        logger.info('pos-lock', 'Terminal unlocked via PIN')
        onUnlock()
        return
      }

      const nextAttempts = failedAttempts + 1
      setFailedAttempts(nextAttempts)
      setPin('')
      if (nextAttempts >= MAX_ATTEMPTS) {
        setCooldownLeft(COOLDOWN_SECONDS)
        setFailedAttempts(0)
        setError(`Demasiados intentos. Espera ${COOLDOWN_SECONDS}s.`)
      } else {
        setError(`PIN incorrecto (${nextAttempts}/${MAX_ATTEMPTS})`)
      }
    } catch (err) {
      logger.warn('pos-lock', 'Error verifying PIN against server', err)
      setError('Sin conexión para validar PIN. Verifica tu red o cierra sesión.')
    } finally {
      setVerifying(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pos-inactivity-lock-title"
    >
      <div className="w-full max-w-sm bg-slate-900 border border-slate-700/70 rounded-3xl p-6 text-white shadow-2xl">
        <div className="flex flex-col items-center text-center mb-5">
          <div className="w-14 h-14 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300 mb-3">
            <Lock className="w-7 h-7" />
          </div>
          <h2 id="pos-inactivity-lock-title" className="text-xl font-black tracking-tight">
            Terminal Bloqueada
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Operador: <span className="text-white font-bold">{(currentUser as User & { name?: string }).name || currentUser.username}</span>
          </p>
        </div>

        {noPinConfigured ? (
          <div className="space-y-4">
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-3.5 text-xs text-amber-200 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                Tu usuario aún no tiene un PIN configurado. Puedes desbloquear esta sesión y asignar un PIN en Administración.
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setNoPinConfigured(false)
                onUnlock()
              }}
              className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl font-bold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              Desbloquear sesión
            </button>
          </div>
        ) : (
          <form onSubmit={handleVerify} className="space-y-4">
            <div>
              <input
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={8}
                value={pin}
                onChange={(e) => {
                  setError(null)
                  setPin(e.target.value.replace(/\D/g, ''))
                }}
                placeholder="Ingresa tu PIN"
                className="w-full text-center tracking-[0.5em] text-xl font-black py-3 px-4 rounded-2xl bg-slate-800 border border-slate-700 focus:border-indigo-500 focus:outline-none text-white placeholder:tracking-normal placeholder:text-sm placeholder:font-medium placeholder:text-slate-500"
                autoFocus
              />
            </div>

            {error && (
              <p className="text-xs text-rose-400 font-semibold text-center">{error}</p>
            )}

            <div className="grid grid-cols-3 gap-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => handleDigit(digit)}
                  disabled={verifying || cooldownLeft > 0}
                  className="py-3 rounded-xl bg-slate-800 hover:bg-slate-700 active:scale-95 font-bold text-lg transition-all disabled:opacity-50 cursor-pointer"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                onClick={handleBackspace}
                disabled={verifying}
                className="py-3 rounded-xl bg-slate-800/70 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition-all cursor-pointer"
                title="Borrar"
              >
                <Delete className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => handleDigit('0')}
                disabled={verifying || cooldownLeft > 0}
                className="py-3 rounded-xl bg-slate-800 hover:bg-slate-700 active:scale-95 font-bold text-lg transition-all disabled:opacity-50 cursor-pointer"
              >
                0
              </button>
              <button
                type="submit"
                disabled={verifying || cooldownLeft > 0 || !pin}
                className="py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center transition-all cursor-pointer"
              >
                {verifying ? <Loader2 className="w-5 h-5 animate-spin" /> : 'OK'}
              </button>
            </div>
          </form>
        )}

        <button
          type="button"
          onClick={onLogout}
          className="mt-4 w-full py-2.5 px-4 rounded-xl bg-slate-800/60 hover:bg-slate-800 text-slate-400 hover:text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Cerrar sesión
        </button>
      </div>
    </div>
  )
}
