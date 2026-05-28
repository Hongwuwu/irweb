"use client"

import { useState } from "react"
import { ChevronDown, Wrench, AlertTriangle, CheckCircle2, Clock, Play } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"

export interface SOPStep {
  id: number
  title: string
  instruction: string
  tools: string[]
  risk: "none" | "caution" | "danger"
  status: "pending" | "active" | "completed"
  details?: string
}

interface SOPWorkflowProps {
  steps: SOPStep[]
  highlightedStep: number | null
  onStepClick: (stepId: number) => void
}

export function SOPWorkflow({ steps, highlightedStep, onStepClick }: SOPWorkflowProps) {
  const [expandedStep, setExpandedStep] = useState<number | null>(null)

  const getStatusIcon = (status: SOPStep["status"]) => {
    switch (status) {
      case "completed":
        return <CheckCircle2 className="w-5 h-5 text-[#22c55e]" />
      case "active":
        return <Play className="w-5 h-5 text-primary" />
      case "pending":
        return <Clock className="w-5 h-5 text-muted-foreground" />
    }
  }

  const getStatusText = (status: SOPStep["status"]) => {
    switch (status) {
      case "completed":
        return "已完成"
      case "active":
        return "进行中"
      case "pending":
        return "待处理"
    }
  }

  const getRiskBadge = (risk: SOPStep["risk"]) => {
    switch (risk) {
      case "caution":
        return (
          <Badge className="bg-[#facc15] text-[#0f172a] hover:bg-[#facc15]/90">
            <AlertTriangle className="w-3 h-3 mr-1" />
            注意
          </Badge>
        )
      case "danger":
        return (
          <Badge className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
            <AlertTriangle className="w-3 h-3 mr-1" />
            危险
          </Badge>
        )
      default:
        return null
    }
  }

  return (
    <Card className="h-full bg-card border-border flex flex-col">
      <CardHeader className="pb-3 flex-shrink-0">
        <CardTitle className="flex items-center gap-2 text-foreground">
          <svg className="w-5 h-5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01"
            />
          </svg>
          标准作业流程
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-0 flex-1 overflow-hidden">
        <ScrollArea className="h-full pr-4">
          <div className="relative">
            {/* Connecting Line */}
            <div className="absolute left-[27px] top-8 bottom-8 w-0.5 bg-border" />

            <div className="space-y-4">
              {steps.map((step, index) => (
                <div
                  key={step.id}
                  className={cn(
                    "relative pl-16 cursor-pointer transition-all duration-300",
                    step.status === "completed" && "opacity-60",
                    highlightedStep === step.id && "animate-glow-blue rounded-lg"
                  )}
                  onClick={() => {
                    onStepClick(step.id)
                    setExpandedStep(expandedStep === step.id ? null : step.id)
                  }}
                >
                  {/* Step Number */}
                  <div
                    className={cn(
                      "absolute left-0 top-0 w-14 h-14 rounded-lg flex items-center justify-center text-xl font-bold z-10",
                      step.status === "active"
                        ? "bg-primary text-primary-foreground shadow-lg shadow-primary/30"
                        : step.status === "completed"
                        ? "bg-[#22c55e]/20 text-[#22c55e] border border-[#22c55e]"
                        : "bg-secondary text-muted-foreground border border-border"
                    )}
                  >
                    {step.id}
                  </div>

                  {/* Step Card */}
                  <div
                    className={cn(
                      "p-4 rounded-lg border transition-all duration-200",
                      step.status === "active"
                        ? "bg-primary/10 border-primary"
                        : "bg-secondary/40 border-[#ffffff1a] hover:border-[#ffffff40] shadow-[inset_0_1px_4px_#ffffff08]"
                    )}
                  >
                    <div className="flex items-start justify-between mb-2">
                      <div className="flex-1">
                        <h4 className="font-semibold text-foreground mb-1">{step.title}</h4>
                        <p className="text-sm text-muted-foreground">{step.instruction}</p>
                      </div>
                      <ChevronDown
                        className={cn(
                          "w-5 h-5 text-muted-foreground transition-transform ml-2 flex-shrink-0",
                          expandedStep === step.id && "rotate-180"
                        )}
                      />
                    </div>

                    <div className="flex items-center flex-wrap gap-2 mt-3">
                      {/* Tools */}
                      {step.tools.map((tool, i) => (
                        <Badge key={i} variant="outline" className="text-muted-foreground border-border">
                          <Wrench className="w-3 h-3 mr-1" />
                          {tool}
                        </Badge>
                      ))}

                      {/* Risk Badge */}
                      {getRiskBadge(step.risk)}

                      {/* Status */}
                      <div className="flex items-center gap-1.5 ml-auto">
                        {getStatusIcon(step.status)}
                        <span
                          className={cn(
                            "text-xs",
                            step.status === "completed"
                              ? "text-[#22c55e]"
                              : step.status === "active"
                              ? "text-primary"
                              : "text-muted-foreground"
                          )}
                        >
                          {getStatusText(step.status)}
                        </span>
                      </div>
                    </div>

                    {/* Expanded Details */}
                    {expandedStep === step.id && step.details && (
                      <div className="mt-4 pt-4 border-t border-border">
                        <p className="text-sm text-muted-foreground">{step.details}</p>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  )
}
