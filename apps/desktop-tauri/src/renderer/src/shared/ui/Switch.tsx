import * as React from 'react'
import { motion } from 'framer-motion'
import { cn } from '@renderer/shared/lib/utils'

interface SwitchProps extends React.InputHTMLAttributes<HTMLInputElement> {
  onCheckedChange?: (checked: boolean) => void
}

const Switch = React.forwardRef<HTMLInputElement, SwitchProps>(
  ({ className, checked, onCheckedChange, ...props }, ref) => {
    const isChecked = Boolean(checked)
    return (
      <label className="relative inline-flex cursor-pointer items-center">
        <input
          type="checkbox"
          className="peer sr-only"
          ref={ref}
          checked={checked}
          onChange={(e) => onCheckedChange?.(e.target.checked)}
          {...props}
        />
        <div
          className={cn(
            'relative h-6 w-11 rounded-full bg-input outline outline-1 outline-transparent transition-colors duration-200 peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary/30',
            className
          )}
        >
          <motion.span
            layout={false}
            initial={false}
            animate={{ x: isChecked ? 20 : 0 }}
            whileTap={{ scaleX: 1.15 }}
            transition={{ type: 'spring', stiffness: 520, damping: 28 }}
            className={cn(
              'pointer-events-none absolute left-[2px] top-[2px] h-5 w-5 rounded-full border shadow-sm transition-colors duration-200',
              isChecked
                ? 'border-transparent bg-primary-foreground'
                : 'border-border bg-background'
            )}
          />
        </div>
      </label>
    )
  }
)
Switch.displayName = 'Switch'

export { Switch }
