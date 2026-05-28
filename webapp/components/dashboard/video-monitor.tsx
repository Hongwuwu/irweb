"use client"

import { useState, useEffect } from "react"
import { Activity, Wifi, WifiOff, AlertTriangle, Shield, Clock } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"

interface DetectedObject {
  id: string
  label: string
  status: "safe" | "warning" | "danger"
  x: number
  y: number
  width: number
  height: number
}

interface AlertEntry {
  id: string
  timestamp: string
  title: string
  message: string
  level: "danger" | "warning" | "info"
}

interface VideoMonitorProps {
  isHighRisk: boolean
  detectedObjects: DetectedObject[]
  streamUrl?: string
  alerts?: AlertEntry[]
  videoLabels?: string[]
}

export function VideoMonitor({
  isHighRisk,
  detectedObjects,
  streamUrl = "/video/stream",
  alerts = [],
  videoLabels = [],
}: VideoMonitorProps) {
  const [streamSrc, setStreamSrc] = useState<string | null>(null)
  const [streamError, setStreamError] = useState(false)

  // 延迟加载视频流，避免 Next.js 生成 preload 阻塞页面
  useEffect(() => {
    const timer = setTimeout(() => setStreamSrc(streamUrl), 100)
    return () => clearTimeout(timer)
  }, [streamUrl])

  const getStatusColor = (status: DetectedObject["status"]) => {
    switch (status) {
      case "safe":
        return "border-[#22c55e] bg-[#22c55e]/10"
      case "warning":
        return "border-[#facc15] bg-[#facc15]/10"
      case "danger":
        return "border-destructive bg-destructive/10 animate-pulse-danger"
    }
  }

  return (
    <Card className="h-full bg-card border-border">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-foreground">
          <Activity className="w-5 h-5 text-primary" />
          实时作业监控
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-0 space-y-3">
        {/* 视频标签条 — 从视频流提取的检索标签 */}
        {videoLabels.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] text-muted-foreground flex-shrink-0">检索标签：</span>
            {videoLabels.map((label, i) => (
              <span
                key={i}
                className="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20"
              >
                {label}
              </span>
            ))}
          </div>
        )}

        {/* 视频画面 */}
        <div
          className={`relative aspect-video rounded-lg overflow-hidden bg-secondary border-2 ${
            isHighRisk ? "border-destructive animate-flash-border" : "border-border"
          }`}
        >
          {/* Video Stream */}
          {streamError || !streamSrc ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-secondary text-muted-foreground">
              {streamError ? (
                <>
                  <WifiOff className="w-8 h-8" />
                  <span className="text-sm">视频流未连接</span>
                  <span className="text-xs text-muted-foreground/60">请确认树莓派已启动推流</span>
                </>
              ) : (
                <>
                  <Wifi className="w-8 h-8 animate-pulse" />
                  <span className="text-sm">正在连接视频流...</span>
                </>
              )}
            </div>
          ) : (
            <img
              src={streamSrc}
              alt="实时视频流"
              className="absolute inset-0 w-full h-full object-cover"
              onError={() => setStreamError(true)}
              onLoad={() => setStreamError(false)}
            />
          )}

          {/* Detection Overlays */}
          {!streamError && streamSrc &&
            detectedObjects.map((obj) => (
              <div
                key={obj.id}
                className={`absolute border-2 rounded ${getStatusColor(obj.status)}`}
                style={{
                  left: `${obj.x}%`,
                  top: `${obj.y}%`,
                  width: `${obj.width}%`,
                  height: `${obj.height}%`,
                }}
              >
                <span
                  className={`absolute -top-6 left-0 text-xs px-2 py-0.5 rounded ${
                    obj.status === "safe"
                      ? "bg-[#22c55e] text-[#ffffff]"
                      : obj.status === "warning"
                        ? "bg-[#facc15] text-[#0f172a]"
                        : "bg-destructive text-destructive-foreground"
                  }`}
                >
                  {obj.label}
                </span>
              </div>
            ))}

          {/* Top Left Status Overlay */}
          <div className="absolute top-3 left-3 flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#0f172a]/80 backdrop-blur-sm">
            {streamError ? (
              <>
                <WifiOff className="w-3 h-3 text-destructive" />
                <span className="text-xs font-medium text-destructive">视频离线</span>
              </>
            ) : streamSrc ? (
              <>
                <div className="w-2 h-2 rounded-full bg-[#22c55e] animate-pulse" />
                <span className="text-xs font-medium text-[#22c55e]">实时分析: 运行中</span>
              </>
            ) : (
              <>
                <div className="w-2 h-2 rounded-full bg-[#facc15] animate-pulse" />
                <span className="text-xs font-medium text-[#facc15]">等待推流...</span>
              </>
            )}
          </div>
        </div>

        {/* 报警日志面板 */}
        <div className="border border-border rounded-lg overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-2 bg-secondary/50 border-b border-border">
            <Shield className="w-3.5 h-3.5 text-muted-foreground" />
            <span className="text-xs font-medium text-muted-foreground">安全报警日志</span>
            {alerts.length > 0 && (
              <span className={cn(
                "text-[10px] px-1.5 py-0.5 rounded-full",
                alerts.some(a => a.level === "danger")
                  ? "bg-destructive/20 text-destructive"
                  : "bg-[#22c55e]/20 text-[#22c55e]"
              )}>
                {alerts.filter(a => a.level === "danger").length > 0
                  ? `${alerts.filter(a => a.level === "danger").length}条高危`
                  : "正常"}
              </span>
            )}
          </div>
          <ScrollArea className="h-[120px]">
            <div className="p-2 space-y-1">
              {alerts.length === 0 ? (
                <div className="flex items-center gap-2 px-2 py-3 text-xs text-muted-foreground">
                  <Clock className="w-3 h-3" />
                  暂无报警记录，系统监控中...
                </div>
              ) : (
                alerts.map((alert) => (
                  <div
                    key={alert.id}
                    className={cn(
                      "flex items-start gap-2 px-2 py-1.5 rounded text-xs",
                      alert.level === "danger"
                        ? "bg-destructive/10 border border-destructive/30"
                        : alert.level === "warning"
                          ? "bg-[#facc15]/10 border border-[#facc15]/30"
                          : "bg-secondary/50"
                    )}
                  >
                    <AlertTriangle className={cn(
                      "w-3 h-3 flex-shrink-0 mt-0.5",
                      alert.level === "danger" ? "text-destructive" : "text-[#facc15]"
                    )} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={cn(
                          "font-medium",
                          alert.level === "danger" ? "text-destructive" : "text-foreground"
                        )}>
                          {alert.title}
                        </span>
                        <span className="text-[10px] text-muted-foreground">{alert.timestamp}</span>
                      </div>
                      <p className="text-muted-foreground mt-0.5">{alert.message}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </ScrollArea>
        </div>
      </CardContent>
    </Card>
  )
}
