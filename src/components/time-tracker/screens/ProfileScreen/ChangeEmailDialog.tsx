import { useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Mail } from 'lucide-react'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { PasswordInput } from '#/components/ui/password-input'
import { authClient } from '#/lib/auth-client'
import { toast } from '#/lib/toast'

export function ChangeEmailDialog({ currentEmail }: { currentEmail: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return

    const form = new FormData(event.currentTarget)
    const newEmail = String(form.get('newEmail')).trim().toLowerCase()
    if (newEmail === currentEmail.toLowerCase()) {
      setError('Enter an email address different from your current one.')
      return
    }

    setError('')
    setPending(true)
    try {
      const result = await authClient.changeSignInEmail({
        newEmail,
        currentPassword: String(form.get('currentPassword')),
      })
      if (result.error) {
        setError(
          result.error.status === 401
            ? 'Your session expired. Sign in and try again.'
            : result.error.message || 'Could not update your email. Try again.',
        )
        return
      }

      setOpen(false)
      toast.success('Sign-in email updated')
      void router.invalidate()
    } catch {
      setError('Could not update your email. Try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (pending) return
        setError('')
        setOpen(nextOpen)
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="mt-2 w-full">
          <Mail className="size-3.5" />
          Change email
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain">
        <DialogHeader>
          <DialogTitle>Change sign-in email</DialogTitle>
          <DialogDescription>
            Use an email address you can access. You’ll use it the next time you
            sign in.
          </DialogDescription>
        </DialogHeader>

        <form className="grid gap-4" onSubmit={handleSubmit}>
          <div className="grid gap-1.5">
            <label htmlFor="new-sign-in-email" className="text-sm font-medium">
              New email address
            </label>
            <Input
              id="new-sign-in-email"
              name="newEmail"
              type="email"
              autoComplete="email"
              maxLength={255}
              required
              readOnly={pending}
            />
          </div>
          <div className="grid gap-1.5">
            <label
              htmlFor="email-current-password"
              className="text-sm font-medium"
            >
              Current password
            </label>
            <PasswordInput
              id="email-current-password"
              name="currentPassword"
              autoComplete="current-password"
              maxLength={128}
              required
              readOnly={pending}
            />
          </div>
          {error && (
            <p role="alert" className="m-0 text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? 'Updating email…' : 'Update email'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
