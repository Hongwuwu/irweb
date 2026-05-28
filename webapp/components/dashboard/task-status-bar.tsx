"use client"

import { ClipboardList, ChevronRight } from "lucide-react"
import { Progress } from "@/components/ui/progress"

interface TaskStatusBarProps {
  taskName: string
  currentStep: number
  totalSteps: number
  onNextStep?: () => void
}

export function TaskStatusBar({ taskName, currentStep, totalSteps, onNextStep }: TaskStatusBarProps) {
  const progress = (currentStep / totalSteps) * 100

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 bg-card border-t border-border">
      <div className="flex items-center justify-between h-14 px-6">
        {/* Task Info */}
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-primary/20 flex items-center justify-center">
            <ClipboardList className="w-4 h-4 text-primary" />
          </div>
          <div>
            <p className="text-sm text-muted-foreground">当前任务</p>
            <p className="text-sm font-medium text-foreground">{taskName}</p>
          </div>
        </div>

        {/* Progress */}
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground">进度</span>
            <div className="w-48 flex items-center gap-3">
              <Progress value={progress} className="h-2 bg-secondary" />
              <span className="text-sm font-medium text-foreground whitespace-nowrap">
                步骤 {currentStep}/{totalSteps}
              </span>
            </div>
          </div>

          {/* Next Step Indicator */}
          <button
            onClick={onNextStep}
            disabled={currentStep >= totalSteps}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <span className="text-sm font-medium">
              {currentStep >= totalSteps ? "已完成" : "下一步"}
            </span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  )
}
