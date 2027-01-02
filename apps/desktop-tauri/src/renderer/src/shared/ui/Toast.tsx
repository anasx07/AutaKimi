import { useEffect } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useUIStore, Toast as ToastType } from '@renderer/shared/model'
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from 'lucide-react'
import { cn } from '@renderer/shared/lib/utils'
import { isMobile } from '@renderer/shared/platform'

export default function ToastContainer() {
  const { toasts } = useUIStore()
  const mobile = isMobile()

  return (
    <div
      className={cn(
        'fixed z-[9999] flex flex-col gap-2 pointer-events-none',
        mobile
          ? 'top-[calc(env(safe-area-inset-top)+1rem)] left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-md'
          : 'bottom-4 right-4'
      )}
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} mobile={mobile} />
        ))}
      </AnimatePresence>
    </div>
  )
}

function ToastItem({ toast, mobile }: { toast: ToastType; mobile: boolean }) {
  const { removeToast } = useUIStore()
  const durationMs = toast.duration === undefined ? 3000 : toast.duration

  useEffect(() => {
    if (durationMs === 0) return
    const timer = setTimeout(() => removeToast(toast.id), durationMs)
    return () => clearTimeout(timer)
  }, [toast.id, durationMs, removeToast])

  const icons = {
    error: <AlertCircle className="h-5 w-5 text-destructive" />,
    success: <CheckCircle2 className="h-5 w-5 text-emerald-500" />,
    warn: <AlertTriangle className="h-5 w-5 text-amber-500" />,
    info: <Info className="h-5 w-5 text-blue-500" />
  }

  const styles = {
    error: 'border-destructive/20 bg-destructive/10 text-destructive-foreground',
    success: 'border-emerald-500/20 bg-emerald-500/10 text-foreground',
    warn: 'border-amber-500/20 bg-amber-500/10 text-foreground',
    info: 'border-blue-500/20 bg-blue-500/10 text-foreground'
  }

  const barStyles = {
    error: 'bg-destructive/75',
    success: 'bg-emerald-500/75',
    warn: 'bg-amber-500/75',
    info: 'bg-blue-500/75'
  }

  return (
    <motion.div
      layout
      initial={mobile ? { opacity: 0, y: -24, scale: 0.96 } : { opacity: 0, x: 40, scale: 0.96 }}
      animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
      exit={mobile ? { opacity: 0, y: -16, scale: 0.94 } : { opacity: 0, x: 36, scale: 0.94 }}
      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      className={cn(
        'pointer-events-auto relative overflow-hidden flex items-start gap-3 px-4 py-3 min-w-[300px] w-full max-w-md rounded-xl border backdrop-blur-xl shadow-2xl',
        styles[toast.type]
      )}
    >
      <div className="mt-0.5 shrink-0">{icons[toast.type]}</div>
      <div className="flex-1 flex flex-col gap-0.5">
        {toast.title && <h4 className="text-sm font-bold leading-none">{toast.title}</h4>}
        <p className="text-sm font-medium leading-relaxed opacity-90">{toast.message}</p>
      </div>
      <button
        onClick={() => removeToast(toast.id)}
        className="ml-2 hover:bg-black/10 dark:hover:bg-white/10 rounded-full p-1 transition-colors self-start active:scale-90"
      >
        <X className="h-4 w-4" />
      </button>

      {durationMs > 0 && (
        <motion.div
          aria-hidden="true"
          initial={{ scaleX: 1 }}
          animate={{ scaleX: 0 }}
          transition={{ duration: durationMs / 1000, ease: 'linear' }}
          className={cn(
            'absolute bottom-0 left-0 right-0 h-[2.5px] origin-left',
            barStyles[toast.type]
          )}
        />
      )}
    </motion.div>
  )
}
