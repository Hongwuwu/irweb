"use client"

import { AlertTriangle, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

interface AlertPopupProps {
  isVisible: boolean
  title: string
  message: string
  suggestedAction: string
  onViewStep: () => void
  onDismiss: () => void
}

export function AlertPopup({
  isVisible,
  title,
  message,
  suggestedAction,
  onViewStep,
  onDismiss,
}: AlertPopupProps) {
  if (!isVisible) return null

  return (
    <div
      className={cn(
        "fixed top-20 right-6 z-50 w-80 animate-in slide-in-from-top-5 fade-in duration-300"
      )}
    >
      <div className="relative bg-card border-2 border-destructive rounded-lg shadow-lg shadow-destructive/20 overflow-hidden">
        {/* Red accent bar */}
        <div className="absolute top-0 left-0 right-0 h-1 bg-destructive" />

        {/* Close button */}
        <Button
          variant="ghost"
          size="icon"
          className="absolute top-2 right-2 h-6 w-6 text-muted-foreground hover:text-foreground"
          onClick={onDismiss}
        >
          <X className="w-4 h-4" />
        </Button>

        <div className="p-4 pt-5">
          {/* Header */}
          <div className="flex items-start gap-3 mb-3">
            <div className="w-10 h-10 rounded-full bg-destructive/20 flex items-center justify-center flex-shrink-0 animate-pulse-danger">
              <AlertTriangle className="w-5 h-5 text-destructive" />
            </div>
            <div>
              <h4 className="font-semibold text-foreground">{title}</h4>
              <p className="text-sm text-muted-foreground mt-1">{message}</p>
            </div>
          </div>

          {/* Suggested Action */}
          <div className="bg-destructive/10 rounded-lg p-3 mb-4">
            <p className="text-sm text-foreground">
              <span className="font-medium text-destructive">建议操作：</span> {suggestedAction}
            </p>
          </div>

          {/* Actions */}
          <div className="flex gap-2">
            <Button
              className="flex-1 bg-primary hover:bg-primary/90 text-primary-foreground"
              onClick={onViewStep}
            >
              查看相关步骤
            </Button>
            <Button
              variant="outline"
              className="border-border text-muted-foreground hover:text-foreground"
              onClick={onDismiss}
            >
              忽略
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
