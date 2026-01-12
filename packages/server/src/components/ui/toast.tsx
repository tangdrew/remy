import { CheckCircleIcon, AlertCircleIcon, InfoIcon, XCircleIcon, XIcon } from 'lucide-react'
import { type ReactNode, createContext, useContext, useState, useCallback } from 'react'
import { cn } from '@/lib/utils'
import { toastAnimation } from '@/lib/animations'

/**
 * Toast notification component with animations.
 *
 * Provides toast notifications with support for different variants,
 * auto-dismiss, and smooth animations.
 *
 * @example
 * ```tsx
 * import { ToastProvider, useToast } from '@/components/ui/toast'
 *
 * function App() {
 *   return (
 *     <ToastProvider>
 *       <YourApp />
 *     </ToastProvider>
 *   )
 * }
 *
 * function YourComponent() {
 *   const { toast } = useToast()
 *
 *   return (
 *     <button onClick={() => toast.success('Saved!')}>
 *       Save
 *     </button>
 *   )
 * }
 * ```
 */

export type ToastVariant = 'default' | 'success' | 'error' | 'warning' | 'info'

export interface Toast {
  id: string
  title?: string
  description?: string
  variant?: ToastVariant
  duration?: number
  action?: {
    label: string
    onClick: () => void
  }
}

interface ToastContextValue {
  toasts: Toast[]
  toast: {
    success: (title: string, description?: string) => void
    error: (title: string, description?: string) => void
    warning: (title: string, description?: string) => void
    info: (title: string, description?: string) => void
    custom: (toast: Omit<Toast, 'id'>) => void
  }
  dismiss: (id: string) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

/**
 * Hook to access toast API.
 * Must be used within a ToastProvider.
 */
export function useToast() {
  const context = useContext(ToastContext)
  if (!context) {
    throw new Error('useToast must be used within ToastProvider')
  }
  return context
}

/**
 * Toast provider component.
 * Wrap your app with this to enable toast notifications.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const addToast = useCallback(
    (toast: Omit<Toast, 'id'>) => {
      const id = Math.random().toString(36).substring(2, 9)
      const newToast = { ...toast, id }

      setToasts((prev) => [...prev, newToast])

      // Auto dismiss after duration
      const duration = toast.duration ?? 5000
      if (duration > 0) {
        setTimeout(() => dismiss(id), duration)
      }
    },
    [dismiss]
  )

  const value: ToastContextValue = {
    toasts,
    toast: {
      success: (title, description) => addToast({ title, description, variant: 'success' }),
      error: (title, description) => addToast({ title, description, variant: 'error' }),
      warning: (title, description) => addToast({ title, description, variant: 'warning' }),
      info: (title, description) => addToast({ title, description, variant: 'info' }),
      custom: addToast,
    },
    dismiss,
  }

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  )
}

/**
 * Toast viewport - renders all active toasts.
 */
function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: Toast[]
  onDismiss: (id: string) => void
}) {
  if (toasts.length === 0) return null

  return (
    <div
      data-slot="toast-viewport"
      className="pointer-events-none fixed top-0 right-0 z-50 flex max-h-screen w-full flex-col-reverse gap-2 p-4 sm:flex-col sm:top-auto sm:bottom-0 sm:right-0 sm:max-w-md"
    >
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  )
}

/**
 * Individual toast item.
 */
function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: string) => void }) {
  const variant = toast.variant ?? 'default'

  return (
    <div
      data-slot="toast"
      data-state="open"
      className={cn(
        'pointer-events-auto group relative flex w-full items-start gap-3 overflow-hidden rounded-lg border p-4 pr-8 shadow-lg transition-all',
        'bg-background',
        toastAnimation.classes.enter,
        // Variant styles
        {
          'border-border': variant === 'default',
          'border-accent bg-accent/10': variant === 'success',
          'border-destructive bg-destructive/10': variant === 'error',
          'border-status-pending bg-status-pending/10': variant === 'warning',
          'border-status-completed bg-status-completed/10': variant === 'info',
        }
      )}
    >
      <ToastIcon variant={variant} />

      <div className="flex-1 space-y-1">
        {toast.title && (
          <div data-slot="toast-title" className="text-sm font-semibold">
            {toast.title}
          </div>
        )}
        {toast.description && (
          <div data-slot="toast-description" className="text-muted-foreground text-sm">
            {toast.description}
          </div>
        )}
        {toast.action && (
          <button
            type="button"
            onClick={toast.action.onClick}
            className="text-accent text-sm font-medium underline-offset-4 hover:underline"
          >
            {toast.action.label}
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        className="absolute top-2 right-2 rounded-xs p-1 text-foreground/50 opacity-0 transition-opacity hover:text-foreground focus:opacity-100 focus:outline-hidden focus:ring-2 group-hover:opacity-100"
        aria-label="Close"
      >
        <XIcon className="size-4" />
      </button>
    </div>
  )
}

/**
 * Toast icon based on variant.
 */
function ToastIcon({ variant }: { variant: ToastVariant }) {
  const iconClass = 'size-5 shrink-0'

  switch (variant) {
    case 'success':
      return <CheckCircleIcon className={cn(iconClass, 'text-accent')} />
    case 'error':
      return <XCircleIcon className={cn(iconClass, 'text-destructive')} />
    case 'warning':
      return <AlertCircleIcon className={cn(iconClass, 'text-status-pending')} />
    case 'info':
      return <InfoIcon className={cn(iconClass, 'text-status-completed')} />
    default:
      return null
  }
}

/**
 * Toast component (for manual rendering).
 * Usually you'll use the useToast hook instead.
 */
export function Toast({
  className,
  variant = 'default',
  ...props
}: React.ComponentProps<'div'> & {
  variant?: ToastVariant
}) {
  return (
    <div
      data-slot="toast"
      className={cn(
        'pointer-events-auto group relative flex w-full items-start gap-3 overflow-hidden rounded-lg border p-4 pr-8 shadow-lg transition-all',
        'bg-background',
        {
          'border-border': variant === 'default',
          'border-accent bg-accent/10': variant === 'success',
          'border-destructive bg-destructive/10': variant === 'error',
          'border-status-pending bg-status-pending/10': variant === 'warning',
          'border-status-completed bg-status-completed/10': variant === 'info',
        },
        className
      )}
      {...props}
    />
  )
}

export function ToastTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div data-slot="toast-title" className={cn('text-sm font-semibold', className)} {...props} />
  )
}

export function ToastDescription({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="toast-description"
      className={cn('text-muted-foreground text-sm', className)}
      {...props}
    />
  )
}

export function ToastAction({ className, ...props }: React.ComponentProps<'button'>) {
  return (
    <button
      type="button"
      data-slot="toast-action"
      className={cn(
        'text-accent text-sm font-medium underline-offset-4 hover:underline',
        className
      )}
      {...props}
    />
  )
}

export function ToastClose({ className, ...props }: React.ComponentProps<'button'>) {
  return (
    <button
      type="button"
      data-slot="toast-close"
      className={cn(
        'absolute top-2 right-2 rounded-xs p-1 text-foreground/50 opacity-0 transition-opacity hover:text-foreground focus:opacity-100 focus:outline-hidden focus:ring-2 group-hover:opacity-100',
        className
      )}
      aria-label="Close"
      {...props}
    >
      <XIcon className="size-4" />
    </button>
  )
}
