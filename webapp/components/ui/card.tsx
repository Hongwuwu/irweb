import * as React from 'react'
import { cn } from '@/lib/utils'

function Card({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card"
      className={cn(
        'relative overflow-hidden text-card-foreground flex flex-col gap-6 py-6 rounded-2xl',
        className,
      )}
      style={{
        background: 'rgba(14, 22, 43, 0.4)',
        backdropFilter: 'blur(12px) saturate(1.8)',
        WebkitBackdropFilter: 'blur(12px) saturate(1.8)',
        border: '1px solid rgba(255,255,255,0.13)',
        boxShadow: '0 8px 32px rgba(0,0,0,0.4), inset 0 4px 20px rgba(255,255,255,0.06)',
      }}
      {...props}
    />
  )
}

function GlassReflection() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 z-[-1] rounded-[inherit]"
      style={{
        background: 'rgba(255,255,255,0.06)',
        backdropFilter: 'blur(1px)',
        boxShadow:
          'inset -10px -8px 0px -11px rgba(255,255,255,0.6), inset 0px -9px 0px -8px rgba(255,255,255,0.6)',
        opacity: 0.4,
        filter: 'blur(1px) brightness(115%)',
      }}
    />
  )
}

function CardHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        '@container/card-header grid auto-rows-min grid-rows-[auto_auto] items-start gap-2 px-6 has-data-[slot=card-action]:grid-cols-[1fr_auto] [.border-b]:pb-6',
        className,
      )}
      {...props}
    />
  )
}

function CardTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-title"
      className={cn('leading-none font-semibold', className)}
      {...props}
    />
  )
}

function CardDescription({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-description"
      className={cn('text-muted-foreground text-sm', className)}
      {...props}
    />
  )
}

function CardAction({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-action"
      className={cn(
        'col-start-2 row-span-2 row-start-1 self-start justify-self-end',
        className,
      )}
      {...props}
    />
  )
}

function CardContent({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-content"
      className={cn('px-6', className)}
      {...props}
    />
  )
}

function CardFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-footer"
      className={cn('flex items-center px-6 [.border-t]:pt-6', className)}
      {...props}
    />
  )
}

export {
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardAction,
  CardDescription,
  CardContent,
  GlassReflection,
}
