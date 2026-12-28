import { useState } from 'react'
import { toast } from '#/lib/toast'
import { KeyRound, X } from 'lucide-react'
import { authClient } from '#/lib/auth-client'
import { PasswordInput } from '#/components/ui/password-input'
import { PasswordStrengthChecklist } from '#/components/auth/PasswordStrengthChecklist'
import { allPasswordRulesPass } from '#/lib/auth-validation'

export function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const [currentPw, setCurrentPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [confirmError, setConfirmError] = useState('')
  const [pending, setPending] = useState(false)

  const newPwValid = allPasswordRulesPass(newPw)
  const submitDisabled = pending || !newPwValid || !currentPw

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setConfirmError('')

    if (!newPwValid) return

    if (newPw !== confirmPw) {
      setConfirmError('Passwords do not match.')
      return
    }

    setPending(true)
    try {
      const result = await authClient.changePassword({
        currentPassword: currentPw,
        newPassword: newPw,
        revokeOtherSessions: false,
      })
      if (result.error) {
        toast.error('Could not change password', {
          description: result.error.message ?? 'Please try again.',
        })
        return
      }
      toast.success('Password changed successfully')
      onClose()
    } catch {
      toast.error('Something went wrong', {
        description: 'Please try again.',
      })
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
        aria-label="Close"
      />
      <div className="relative w-full max-w-sm rounded-2xl border border-stone bg-eggshell p-6 shadow-[var(--shadow-whisper)]">
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="size-5 text-foreground" />
            <h3 className="m-0 text-base font-bold text-foreground">
              Change password
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-7 place-items-center rounded-full text-smoke hover:bg-accent hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="grid gap-3">
          <div className="grid gap-1.5">
            <label
              htmlFor="cp-current"
              className="text-xs font-semibold text-foreground"
            >
              Current password
            </label>
            <PasswordInput
              id="cp-current"
              value={currentPw}
              onChange={(e) => setCurrentPw(e.target.value)}
              required
              autoComplete="current-password"
              className="h-control text-sm"
            />
          </div>

          <div className="grid gap-1.5">
            <label
              htmlFor="cp-new"
              className="text-xs font-semibold text-foreground"
            >
              New password
            </label>
            <PasswordInput
              id="cp-new"
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              required
              autoComplete="new-password"
              className="h-control text-sm"
            />
            <PasswordStrengthChecklist password={newPw} />
          </div>

          <div className="grid gap-1.5">
            <label
              htmlFor="cp-confirm"
              className="text-xs font-semibold text-foreground"
            >
              Confirm new password
            </label>
            <PasswordInput
              id="cp-confirm"
              value={confirmPw}
              onChange={(e) => {
                setConfirmPw(e.target.value)
                setConfirmError('')
              }}
              required
              autoComplete="new-password"
              className="h-control text-sm"
            />
            {confirmError && (
              <p className="text-xs text-red-500">{confirmError}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitDisabled}
            className="mt-1 h-control w-full rounded-full bg-primary-action text-sm font-bold text-primary-action-foreground transition-colors disabled:bg-warm-taupe disabled:text-smoke"
          >
            {pending ? 'Updating…' : 'Update password'}
          </button>
        </form>
      </div>
    </div>
  )
}
