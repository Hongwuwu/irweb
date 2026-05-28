"use client"

import { useState, useRef, useEffect, useCallback } from "react"
import { Send, ImagePlus, Bot, User, Loader2, Cpu, Cloud } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"

type ModelMode = "cloud" | "local"

interface ContentBlock {
  type: "text" | "image"
  content?: string
  src?: string
  caption?: string
}

interface Message {
  id: string
  role: "user" | "assistant"
  content: string
  image?: string
  blocks?: ContentBlock[]  // 图文混排块
}

interface AIAssistantProps {
  currentStepContext: string
  taskId: number
  currentStep: number
  onAskQuestion: (question: string) => void
  apiBase: string
  backendOnline: boolean
  mountedDoc?: string | null
}

const INITIAL_MESSAGE: Message = {
  id: "1",
  role: "assistant",
  content: "**文档自动检索完成**\n\n当前作业环境：摩托车发动机检修\n已自动加载：《摩托车发动机维修手册》（58张插图已索引）\n\n请问您需要什么帮助？",
}

const QUICK_QUESTIONS = [
  "当前步骤需要注意什么？",
  "使用的工具有哪些？",
  "涉及的安全风险是什么？",
  "手册中对这一步的具体要求？",
]

// ============================================================
// 轻量级 Markdown 渲染器（零依赖）
// ============================================================
function renderMarkdown(text: string): string {
  let html = text
    // 转义 HTML
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")

    // 粗体 **text**
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")

    // 行内代码 `code`
    .replace(/`([^`]+)`/g, "<code class='inline-code'>$1</code>")

    // 标题 ###
    .replace(/^### (.+)$/gm, "<h4 class='md-h4'>$1</h4>")
    .replace(/^## (.+)$/gm, "<h3 class='md-h3'>$1</h3>")

    // 无序列表
    .replace(/^- (.+)$/gm, "<li class='md-li'>$1</li>")

    // 有序列表
    .replace(/^\d+\.\s+(.+)$/gm, "<li class='md-li-ordered'>$1</li>")

    // 水平线
    .replace(/^---$/gm, "<hr class='md-hr'/>")

    // 段落：双换行
    .replace(/\n\n/g, "</p><p class='md-p'>")

  // 单换行 → <br>
  html = html.replace(/\n/g, "<br/>")

  return `<p class='md-p'>${html}</p>`
}

export function AIAssistant({ currentStepContext, taskId, currentStep, onAskQuestion, apiBase, backendOnline, mountedDoc }: AIAssistantProps) {
  const [messages, setMessages] = useState<Message[]>([INITIAL_MESSAGE])
  const [inputValue, setInputValue] = useState("")
  const [loading, setLoading] = useState(false)
  const [modelMode, setModelMode] = useState<ModelMode>("cloud")
  const viewportRef = useRef<HTMLDivElement | null>(null)

  // 自动滚动到底部 — 使用 ScrollArea 内部的 viewport 元素
  const scrollToBottom = useCallback(() => {
    // 用 requestAnimationFrame 等 DOM 更新完
    requestAnimationFrame(() => {
      // 从 ScrollArea 内部找到真正的滚动容器
      const container = document.querySelector('[data-slot="scroll-area-viewport"]')
      if (container) {
        container.scrollTop = container.scrollHeight
      }
    })
  }, [])

  useEffect(() => {
    scrollToBottom()
  }, [messages, scrollToBottom])

  const handleSend = async () => {
    if (!inputValue.trim() || loading) return

    const userMsg: Message = {
      id: Date.now().toString(),
      role: "user",
      content: inputValue.trim(),
    }

    setMessages((prev) => [...prev, userMsg])
    onAskQuestion(inputValue)
    setInputValue("")
    setLoading(true)

    if (!backendOnline) {
      setTimeout(() => {
        setMessages((prev) => [...prev, {
          id: (Date.now() + 1).toString(),
          role: "assistant",
          content: "（离线模式）后端服务未连接，请先启动 irbackend。启动后可获得基于维修手册的 RAG 智能回答。",
        }])
        setLoading(false)
      }, 800)
      return
    }

    try {
      const allMessages = [...messages, userMsg].map((m) => ({
        role: m.role,
        content: m.content,
      }))

      const res = await fetch(`${apiBase}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: allMessages,
          context: { currentStep, taskId, mountedDoc: mountedDoc || "" },
          model: modelMode,
        }),
      })

      if (!res.ok) throw new Error(`HTTP ${res.status}`)

      const data = await res.json()

      setMessages((prev) => [...prev, {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: data.answer,
        blocks: data.blocks || [],
      }])
    } catch (err) {
      setMessages((prev) => [...prev, {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: `抱歉，AI 服务暂时不可用。${err instanceof Error ? err.message : ""}`,
      }])
    } finally {
      setLoading(false)
    }
  }

  const handleQuickQuestion = (question: string) => {
    setInputValue(question)
  }

  return (
    <Card className="h-full bg-card border-border flex flex-col overflow-hidden">
      <CardHeader className="pb-2 flex-shrink-0">
        <CardTitle className="flex items-center gap-2 text-foreground">
          <Bot className="w-5 h-5 text-primary" />
          AI 助手
          {backendOnline ? (
            <span className="text-xs text-[#22c55e] font-normal ml-2">
              ● {modelMode === "cloud" ? "云端模型" : "本地模型"}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground font-normal ml-2">离线模式</span>
          )}
          {/* 模型切换 */}
          {backendOnline && (
            <div className="ml-auto flex rounded-md border border-border overflow-hidden">
              <button
                onClick={() => setModelMode("cloud")}
                className={cn(
                  "flex items-center gap-1 px-2 py-0.5 text-xs transition-colors",
                  modelMode === "cloud"
                    ? "bg-primary text-primary-foreground"
                    : "bg-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                <Cloud className="w-3 h-3" />
                云端
              </button>
              <button
                onClick={() => setModelMode("local")}
                className={cn(
                  "flex items-center gap-1 px-2 py-0.5 text-xs transition-colors",
                  modelMode === "local"
                    ? "bg-primary text-primary-foreground"
                    : "bg-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                <Cpu className="w-3 h-3" />
                本地
              </button>
            </div>
          )}
        </CardTitle>
        {backendOnline && (
          <div className="mt-2 space-y-1.5">
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-primary/10 border border-primary/20 text-xs text-muted-foreground">
              <svg className="w-3.5 h-3.5 text-primary flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <span>已加载：《摩托车发动机维修手册》</span>
              <span className="text-primary">· 58图</span>
            </div>
            {mountedDoc && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#22c55e]/10 border border-[#22c55e]/20 text-xs">
                <svg className="w-3 h-3 text-[#22c55e] flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                <span className="text-[#22c55e]">已挂载：{mountedDoc}</span>
              </div>
            )}
          </div>
        )}
      </CardHeader>
      <CardContent className="p-4 pt-0 flex-1 flex flex-col min-h-0">
        {/* 消息列表 — 可滚动区域 */}
        <ScrollArea className="flex-1 min-h-0 pr-4 mb-4">
          <div className="space-y-4">
            {messages.map((message) => (
              <div
                key={message.id}
                className={cn("flex gap-3", message.role === "user" ? "flex-row-reverse" : "flex-row")}
              >
                {/* Avatar */}
                <div
                  className={cn(
                    "w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0",
                    message.role === "user" ? "bg-primary" : "bg-secondary"
                  )}
                >
                  {message.role === "user" ? (
                    <User className="w-4 h-4 text-primary-foreground" />
                  ) : (
                    <Bot className="w-4 h-4 text-primary" />
                  )}
                </div>
                {/* 消息气泡 */}
                <div
                  className={cn(
                    "max-w-[80%] p-3 rounded-lg text-sm",
                    message.role === "user"
                      ? "bg-primary text-primary-foreground rounded-tr-none shadow-[0_0_12px_rgba(108,92,240,0.4)]"
                      : "bg-secondary/60 text-foreground rounded-tl-none border border-[#ffffff1a] shadow-[inset_0_2px_8px_#ffffff0a]"
                  )}
                >
                  {message.role === "user" ? (
                    <p className="whitespace-pre-line">{message.content}</p>
                  ) : message.blocks && message.blocks.length > 0 ? (
                    /* 图文混排模式 */
                    <div className="space-y-3">
                      {message.blocks.map((block, i) =>
                        block.type === "text" ? (
                          <div
                            key={i}
                            className="markdown-body"
                            dangerouslySetInnerHTML={{ __html: renderMarkdown(block.content || "") }}
                          />
                        ) : (
                          <div key={i} className="my-3">
                            <a href={block.src} target="_blank" rel="noopener noreferrer">
                              <img
                                src={block.src!}
                                alt={block.caption || "手册图片"}
                                className="max-w-[280px] rounded border border-border object-contain bg-background/50 hover:border-primary transition-colors"
                                loading="lazy"
                              />
                            </a>
                            {block.caption && (
                              <p className="text-xs text-muted-foreground mt-1 italic">
                                图：{block.caption}
                              </p>
                            )}
                          </div>
                        )
                      )}
                    </div>
                  ) : (
                    /* 降级：纯文本渲染 */
                    <div
                      className="markdown-body"
                      dangerouslySetInnerHTML={{ __html: renderMarkdown(message.content) }}
                    />
                  )}
                  {message.image && (
                    <div className="mt-2 rounded overflow-hidden">
                      <img src={message.image} alt="上传的图片" className="max-w-full h-auto" />
                    </div>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex gap-3">
                <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center">
                  <Bot className="w-4 h-4 text-primary" />
                </div>
                <div className="bg-secondary rounded-lg rounded-tl-none p-3">
                  <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                </div>
              </div>
            )}
          </div>
        </ScrollArea>

        {/* 快捷问题 — flex-shrink-0 防止被挤出 */}
        <div className="flex flex-wrap gap-2 mb-4 flex-shrink-0">
          {QUICK_QUESTIONS.map((question, index) => (
            <Button
              key={index}
              variant="outline"
              size="sm"
              className="text-xs border-border text-muted-foreground hover:text-foreground hover:border-primary"
              onClick={() => handleQuickQuestion(question)}
            >
              {question}
            </Button>
          ))}
        </div>

        {/* 输入框 — flex-shrink-0 防止被挤出 */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground flex-shrink-0">
            <ImagePlus className="w-5 h-5" />
          </Button>
          <Input
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="输入您的问题..."
            className="bg-secondary border-border text-foreground placeholder:text-muted-foreground"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault()
                handleSend()
              }
            }}
            disabled={loading}
          />
          <Button
            size="icon"
            className="bg-primary hover:bg-primary/90 text-primary-foreground flex-shrink-0"
            onClick={handleSend}
            disabled={loading}
          >
            <Send className="w-4 h-4" />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
