import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { upload } from '@imagekit/react'
import { Camera, Loader2 } from 'lucide-react'
import { getImageKitTokenFn } from '#/lib/server/tracker'

const MAX_FILE_SIZE_MB = 2
const UPLOAD_COOLDOWN_S = 60

/**
 * The profile avatar itself: click it or drop an image on it to upload a new
 * picture. `fallback` renders inside the circle when there is no picture yet.
 */
export function ImageUploader({
  currentUrl,
  onChange,
  fallback,
}: {
  currentUrl: string
  onChange: (url: string) => void
  fallback?: ReactNode
}) {
  const [uploading, setUploading] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [cooldownLeft, setCooldownLeft] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const previewUrlRef = useRef<string | null>(null)

  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    }
  }, [])

  // Releases the current preview blob URL. Safe to call when there is none.
  function revokePreview() {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
  }

  function startCooldown() {
    if (intervalRef.current) clearInterval(intervalRef.current)
    let remaining = UPLOAD_COOLDOWN_S
    setCooldownLeft(remaining)
    intervalRef.current = setInterval(() => {
      remaining -= 1
      setCooldownLeft(Math.max(0, remaining))
      if (remaining <= 0 && intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }, 1000)
  }

  async function handleFile(file: File) {
    if (cooldownLeft > 0) return

    if (!file.type.match(/^image\/(jpeg|jpg|png|webp)$/)) {
      setError('Only JPEG, PNG, or WebP images are accepted.')
      return
    }
    if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
      setError(`File must be under ${MAX_FILE_SIZE_MB}MB.`)
      return
    }

    setError(null)
    revokePreview()
    const previewUrl = URL.createObjectURL(file)
    previewUrlRef.current = previewUrl
    setPreview(previewUrl)
    setUploading(true)

    try {
      const auth = await getImageKitTokenFn()

      const result = await upload({
        file,
        fileName: `avatar-${Date.now()}`,
        publicKey: auth.publicKey,
        token: auth.token,
        expire: auth.expire,
        signature: auth.signature,
        folder: '/avatars',
        useUniqueFileName: true,
      })

      if (!result.url)
        throw new Error('Upload succeeded but no URL was returned.')
      onChange(result.url)
      startCooldown()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Upload failed. Please try again.',
      )
      revokePreview()
      setPreview(null)
    } finally {
      setUploading(false)
    }
  }

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (file) void handleFile(file)
    e.target.value = ''
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files.item(0)
    if (file) void handleFile(file)
  }

  const displayUrl = preview ?? currentUrl
  const disabled = uploading || cooldownLeft > 0

  return (
    <div className="grid justify-items-center gap-2">
      <button
        type="button"
        onClick={() => !disabled && inputRef.current?.click()}
        onDrop={disabled ? undefined : handleDrop}
        onDragOver={
          disabled
            ? undefined
            : (e) => {
                e.preventDefault()
                setDragging(true)
              }
        }
        onDragLeave={disabled ? undefined : () => setDragging(false)}
        disabled={disabled}
        className={`group relative size-24 rounded-full ring-4 transition-shadow focus-visible:outline-none focus-visible:ring-primary ${
          dragging ? 'ring-primary' : 'ring-muted'
        } ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}
        aria-label="Change profile picture"
        title={
          cooldownLeft > 0
            ? `Please wait ${cooldownLeft}s before uploading again`
            : 'Click or drop an image to change your picture'
        }
      >
        {displayUrl ? (
          <img
            src={displayUrl}
            alt="Avatar preview"
            className="size-full rounded-full object-cover"
          />
        ) : (
          (fallback ?? (
            <span className="flex size-full items-center justify-center rounded-full bg-warm-taupe">
              <Camera className="size-8 text-smoke" />
            </span>
          ))
        )}

        {/* Hover / busy overlay */}
        <span
          className={`absolute inset-0 flex items-center justify-center rounded-full bg-black/45 transition-opacity ${
            uploading || dragging
              ? 'opacity-100'
              : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
          }`}
        >
          {uploading ? (
            <Loader2 className="size-6 animate-spin text-white" />
          ) : cooldownLeft > 0 ? (
            <span className="text-sm font-semibold text-white">
              {cooldownLeft}s
            </span>
          ) : (
            <Camera className="size-6 text-white" />
          )}
        </span>

        {/* Always-visible badge so the avatar reads as editable */}
        <span className="absolute right-0 bottom-0 flex size-8 items-center justify-center rounded-full border-2 border-eggshell bg-primary text-primary-foreground shadow-sm">
          {uploading ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Camera className="size-3.5" />
          )}
        </span>
      </button>

      <p className="m-0 text-center text-xs text-smoke">
        {uploading
          ? 'Uploading…'
          : cooldownLeft > 0
            ? `Next upload available in ${cooldownLeft}s`
            : `JPEG, PNG or WebP · max ${MAX_FILE_SIZE_MB}MB`}
      </p>

      {error && (
        <p className="m-0 text-center text-xs font-semibold text-destructive">
          {error}
        </p>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp"
        className="hidden"
        onChange={handleInputChange}
        aria-label="Upload profile image"
      />
    </div>
  )
}
