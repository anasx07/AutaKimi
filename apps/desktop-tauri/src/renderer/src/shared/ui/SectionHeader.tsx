import { ReactNode, ElementType } from 'react'
import { cn } from '@renderer/shared/lib/utils'

interface SectionHeaderProps {
  title: string
  icon: ElementType
  children?: ReactNode // Right slot
  className?: string
  variant?: 'primary' | 'destructive' | 'yellow'
}

export const SectionHeader = ({
  title,
  icon: Icon,
  children,
  className,
  variant = 'primary'
}: SectionHeaderProps) => {
  const iconVariantClasses = {
    primary: 'text-primary bg-primary/10 border-primary/20',
    destructive: 'text-destructive bg-destructive/10 border-destructive/20',
    yellow: 'text-yellow-500 bg-yellow-500/10 border-yellow-500/20'
  }

  const titleVariantClasses = {
    primary: 'text-foreground',
    destructive: 'text-destructive',
    yellow: 'text-foreground'
  }

  return (
    <div
      className={cn(
        'flex items-center justify-between pb-3 border-b border-border/60',
        className
      )}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className={cn(
            'inline-flex items-center justify-center w-7 h-7 rounded-lg border shrink-0',
            iconVariantClasses[variant]
          )}
        >
          <Icon className="h-4 w-4 shrink-0" />
        </span>
        <h2
          className={cn(
            'text-xs font-semibold uppercase tracking-[0.14em] truncate',
            titleVariantClasses[variant]
          )}
        >
          {title}
        </h2>
      </div>
      {children}
    </div>
  )
}
