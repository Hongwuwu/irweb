"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { TopBar } from "@/components/dashboard/top-bar"
import { VideoMonitor } from "@/components/dashboard/video-monitor"
import { SOPWorkflow, SOPStep } from "@/components/dashboard/sop-workflow"
import { AIAssistant } from "@/components/dashboard/ai-assistant"
import { AlertPopup } from "@/components/dashboard/alert-popup"
import { TaskStatusBar } from "@/components/dashboard/task-status-bar"

// 生产部署时前后端同域（Nginx 代理 /api/* → 后端），用空字符串
// 本地开发时设置 NEXT_PUBLIC_API_BASE=http://localhost:8001
const API_BASE = process.env.NEXT_PUBLIC_API_BASE || ""

// 离线后备数据（后端不可用时使用）
const FALLBACK_STEPS: SOPStep[] = [
  {
    id: 1, title: "安全检查与准备", instruction: "确认发动机冷却、断电，准备检修工具与维修手册",
    tools: ["防护手套", "护目镜", "工具套装", "电压表", "灭火器"],
    risk: "danger", status: "completed",
    details: "【操作规范】\n① 确认发动机已停机至少30分钟，触摸缸盖确认温度已降至室温\n② 断开蓄电池负极，使用电压表确认电路无残留电压\n③ 检查工作区域通风良好，灭火器在位且未过期\n④ 穿戴防护手套、护目镜\n⑤ 按手册第一章「安全操作规范」逐项确认开工条件\n\n【验收标准】\n✓ 发动机表面温度 < 40°C\n✓ 电压表读数 0V\n✓ 灭火器压力表在绿色区域\n✓ 个人防护装备穿戴齐全",
  },
  {
    id: 2, title: "发动机外部拆卸", instruction: "按标准顺序拆卸外部组件：排气管 → 化油器 → 缸盖罩 → 气缸盖",
    tools: ["套筒扳手组", "十字/一字螺丝刀", "扭力扳手", "零件盘", "标记笔"],
    risk: "danger", status: "active",
    details: "【拆卸顺序】\n① 排气管：松开排气管固定螺母（M8），取下排气垫片（一次性件，需更换）\n② 化油器：先关闭燃油开关，排空浮子室，断开油门拉线和阻风门拉线\n③ 缸盖罩：对角均匀松开4颗M6螺栓，取下缸盖罩及密封垫\n④ 气缸盖：分2-3次对角均匀松开8颗M8×110缸盖螺栓，防止缸盖变形\n\n【关键力矩参考】\n- 缸盖螺栓：18-22 N·m\n- 排气管螺母：15-18 N·m\n\n【注意事项】\n⚠ 拆卸前必须对准正时标记（磁电机转子\"T\"标记）\n⚠ 拆下的零件按顺序放入零件盘并标记编号\n⚠ 缸盖垫片为一次性件，必须更换",
  },
  {
    id: 3, title: "零部件检查与测量", instruction: "使用量具检查活塞、气缸壁、活塞环、气门等关键部件的磨损情况",
    tools: ["游标卡尺(0.02mm精度)", "千分尺", "内径百分表", "塞尺", "检修记录表"],
    risk: "caution", status: "pending",
    details: "【气缸检测】\n① 气缸内径：取上、中、下三个位置，每个位置测平行和垂直两个方向（共6个数据）\n② 椭圆度 ≤ 0.05mm，超差需镗缸或更换\n③ 检查气缸壁有无刮痕、拉伤\n\n【活塞检测】\n① 活塞外径：在活塞销孔上方10mm处测量\n② 活塞与气缸间隙标准值：0.020-0.045mm\n\n【活塞环检测】\n① 第一道环端隙：0.15-0.35mm\n② 第二道环端隙：0.30-0.50mm\n③ 油环端隙：0.20-0.70mm\n④ 检查环槽侧隙，活塞环应转动灵活无卡滞\n\n【气门检测】\n① 气门杆外径：进气4.975-4.990mm，排气4.955-4.970mm\n② 气门与导管间隙：进气0.010-0.037mm，排气0.030-0.057mm\n\n【记录要求】\n所有测量数据填入检修记录表，超差项用红笔标注",
  },
  {
    id: 4, title: "维修与更换作业", instruction: "根据检查结果更换磨损超差部件，清理积碳，研磨气门",
    tools: ["活塞环拆卸钳", "气门研磨膏(粗/中/细)", "化油器清洗剂", "软刮刀", "新密封垫片套件"],
    risk: "caution", status: "pending",
    details: "【活塞环更换】\n① 使用活塞环拆卸钳依次取下旧环\n② 清洁环槽（禁止使用钢刷，防损伤槽面）\n③ 安装新环：环口相互错开120°，有标记面朝上（R=第一道，2R=第二道）\n\n【气门研磨】\n① 使用气门研磨膏分三级研磨：粗 → 中 → 细\n② 研磨至密封线连续、均匀（宽度1.0-1.5mm）\n③ 用气密性测试确认密封良好\n\n【积碳清理】\n① 缸盖燃烧室积碳用软刮刀清理\n② 活塞顶部积碳用化油器清洗剂浸泡后擦拭\n③ 禁止使用钢丝刷或砂纸\n\n【更换清单】\n✓ 缸盖垫片 ✓ 排气垫片 ✓ 所有O型圈 ✓ 密封垫片套件",
  },
  {
    id: 5, title: "发动机组装", instruction: "按标准力矩组装发动机：气缸 → 缸盖 → 正时链条 → 化油器 → 排气管",
    tools: ["扭力扳手", "密封垫片套件", "螺纹紧固胶", "机油壶"],
    risk: "danger", status: "pending",
    details: "【组装顺序】\n① 安装气缸垫片（新件）→ 安装气缸 → 对角均匀拧紧M6×30螺栓\n② 安装缸盖垫片（新件）→ 安装缸盖 → 分2-3次对角拧紧M8×110螺栓至18-22N·m\n③ 安装正时链条：对准曲轴\"T\"标记和凸轮轴正时链轮刻线\n④ 安装涨紧器 → 手动盘车两圈确认正时无误\n⑤ 安装缸盖罩 → 化油器 → 排气管\n\n【关键力矩】\n- 缸盖螺栓(M8×110)：18-22 N·m\n- 气缸螺栓(M6×30)：10-14 N·m\n- 凸轮轴座盖螺栓：10-14 N·m\n\n【注意事项】\n⚠ 所有密封面涂发动机机油预润滑\n⚠ 正时标记错齿会导致发动机严重损坏\n⚠ 组装完成后手动盘车确认运转顺畅无卡滞",
  },
  {
    id: 6, title: "试车与调试", instruction: "启动发动机，检查运转状态，调整怠速与混合比，路试验证",
    tools: ["转速表", "混合比调节螺丝刀", "听诊器", "扭力扳手", "验收报告表"],
    risk: "none", status: "pending",
    details: "【启动前检查】\n① 确认机油加注至规定油位（检查油尺）\n② 确认冷却液加注到位\n③ 确认各管路连接正确、无松动\n④ 确认油门手柄转动灵活、回位正常\n\n【冷车启动】\n① 打开燃油开关，关闭阻风门\n② 启动发动机，暖机3-5分钟\n③ 观察排烟颜色：蓝烟=烧机油，黑烟=混合气过浓，白烟=正常\n\n【怠速调整】\n① 热机后调整怠速至1400±100 rpm\n② 调整混合比螺钉至发动机运转最平稳位置\n③ 急加油门应响应灵敏，回油不熄火\n\n【路试验证】\n① 路试3-5km，检查加速、减速、怠速稳定性\n② 路试后复紧所有外露螺栓\n③ 检查有无漏油、异响\n④ 填写验收报告",
  },
]

const FALLBACK_OBJECTS = [
  { id: "1", label: "操作员", status: "safe" as const, x: 20, y: 30, width: 25, height: 45 },
  { id: "2", label: "气缸盖", status: "warning" as const, x: 55, y: 25, width: 20, height: 30 },
  { id: "3", label: "工具箱", status: "safe" as const, x: 75, y: 60, width: 15, height: 20 },
]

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

const INITIAL_ALERTS: AlertEntry[] = [
  {
    id: "init-1",
    timestamp: new Date(Date.now() - 120000).toLocaleTimeString(),
    title: "防护装备检测",
    message: "检测到操作员未佩戴防护手套，系统已标记提醒。",
    level: "warning",
  },
]

export default function InspectionDashboard() {
  const [steps, setSteps] = useState<SOPStep[]>(FALLBACK_STEPS)
  const [detectedObjects, setDetectedObjects] = useState<DetectedObject[]>(FALLBACK_OBJECTS)
  const [isHighRisk, setIsHighRisk] = useState(false)
  const [showAlert, setShowAlert] = useState(false)
  const [alertData, setAlertData] = useState({ title: "", message: "", suggestedAction: "" })
  const [highlightedStep, setHighlightedStep] = useState<number | null>(null)
  const [systemStatus, setSystemStatus] = useState<"normal" | "risk">("normal")
  const [backendOnline, setBackendOnline] = useState(false)
  const [taskId, setTaskId] = useState(1)
  const [alertLog, setAlertLog] = useState<AlertEntry[]>(INITIAL_ALERTS)
  const [videoLabels, setVideoLabels] = useState<string[]>(
    FALLBACK_OBJECTS.map(o => o.label)
  )
  // 文档检索
  const SEARCH_TYPES = ["关键词", "设备型号", "故障现象", "部件名称"] as const
  const [searchType, setSearchType] = useState<string>("关键词")
  const [searchInput, setSearchInput] = useState("")
  const [searchResults, setSearchResults] = useState<any[]>([])
  const [searching, setSearching] = useState(false)
  const [mountedDoc, setMountedDoc] = useState<string | null>(null)
  const [showSearchDropdown, setShowSearchDropdown] = useState(false)
  const alertWsRef = useRef<WebSocket | null>(null)
  const detectionWsRef = useRef<WebSocket | null>(null)

  const currentStep = steps.find((s) => s.status === "active")?.id || 1
  const totalSteps = steps.length

  // --- 从后端加载 SOP 任务 ---
  useEffect(() => {
    fetch(`${API_BASE}/api/tasks`)
      .then((res) => res.json())
      .then((tasks) => {
        if (tasks.length > 0) {
          setSteps(tasks[0].steps)
          setTaskId(tasks[0].id)
          setBackendOnline(true)
        }
      })
      .catch(() => console.log("[frontend] 后端未连接，使用离线数据"))
  }, [])

  // --- WebSocket URL 工具函数 ---
  const getWsUrl = (path: string) => {
    if (API_BASE) {
      const protocol = API_BASE.startsWith("https") ? "wss" : "ws"
      const host = API_BASE.replace(/^https?:\/\//, "")
      return `${protocol}://${host}${path}`
    }
    if (typeof window === "undefined") return ""
    const protocol = window.location.protocol === "https:" ? "wss" : "ws"
    return `${protocol}://${window.location.host}${path}`
  }

  // --- WebSocket: 检测数据 ---
  useEffect(() => {
    let reconnectTimer: ReturnType<typeof setTimeout>
    let mounted = true

    const connectDetections = () => {
      const ws = new WebSocket(getWsUrl("/ws/detections"))

      ws.onopen = () => {
        console.log("[ws] detections connected")
        setBackendOnline(true)
      }
      ws.onmessage = (e) => {
        if (!mounted) return
        try {
          const data = JSON.parse(e.data)
          if (Array.isArray(data)) {
            setDetectedObjects(data)
            // 提取标签用于视频标签条
            setVideoLabels(data.map((o: DetectedObject) => o.label))
          }
        } catch {}
      }
      ws.onclose = () => {
        if (mounted) reconnectTimer = setTimeout(connectDetections, 5000)
      }
      ws.onerror = () => ws.close()
      detectionWsRef.current = ws
    }

    connectDetections()
    return () => { mounted = false; clearTimeout(reconnectTimer); detectionWsRef.current?.close() }
  }, [])

  // --- WebSocket: 告警 ---
  useEffect(() => {
    let reconnectTimer: ReturnType<typeof setTimeout>
    let mounted = true

    const connectAlerts = () => {
      const ws = new WebSocket(getWsUrl("/ws/alerts"))

      ws.onopen = () => console.log("[ws] alerts connected")
      ws.onmessage = (e) => {
        if (!mounted) return
        try {
          const alert = JSON.parse(e.data)
          // 添加到报警日志
          const entry: AlertEntry = {
            id: Date.now().toString(),
            timestamp: new Date().toLocaleTimeString(),
            title: alert.title || "系统通知",
            message: alert.message || "",
            level: alert.type === "risk" ? "danger" : "info",
          }
          setAlertLog((prev) => [entry, ...prev].slice(0, 20))

          // 高危告警触发弹窗
          if (alert.type === "risk" || alert.title?.includes("异常") || alert.title?.includes("告警")) {
            setShowAlert(true)
            setIsHighRisk(true)
            setSystemStatus("risk")
            setAlertData({
              title: alert.title || "风险告警",
              message: alert.message || "",
              suggestedAction: alert.suggestedAction || "请查看相关步骤",
            })
          }
        } catch {}
      }
      ws.onclose = () => {
        if (mounted) reconnectTimer = setTimeout(connectAlerts, 10000)
      }
      ws.onerror = () => ws.close()
      alertWsRef.current = ws
    }

    connectAlerts()
    return () => { mounted = false; clearTimeout(reconnectTimer); alertWsRef.current?.close() }
  }, [])

  // 后备：后端不可用时用 5 秒定时器触发模拟告警
  useEffect(() => {
    if (backendOnline) return
    const timer = setTimeout(() => {
      setIsHighRisk(true)
      setShowAlert(true)
      setSystemStatus("risk")
      setAlertData({
        title: "安全风险告警",
        message: "检测到缸盖螺栓力矩异常，可能未按规定顺序拆卸",
        suggestedAction: "返回步骤 2 检查缸盖拆卸顺序并确认力矩值",
      })
      setDetectedObjects((prev) =>
        prev.map((obj) => (obj.id === "2" ? { ...obj, status: "danger" as const } : obj))
      )
      setAlertLog((prev) => [{
        id: Date.now().toString(),
        timestamp: new Date().toLocaleTimeString(),
        title: "拆卸顺序违规",
        message: "缸盖螺栓未按对角线顺序松开，存在缸盖变形风险。建议立即停止操作并纠正。",
        level: "danger",
      }, ...prev])
      setVideoLabels(["操作员", "气缸盖", "工具", "发动机"])
    }, 5000)
    return () => clearTimeout(timer)
  }, [backendOnline])

  // --- 点击步骤：展开详情 + 通知后端 ---
  const handleStepClick = useCallback((stepId: number) => {
    // 通知后端更新步骤状态
    fetch(`${API_BASE}/api/tasks/${taskId}/steps/${stepId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "active" }),
    }).catch(() => {})

    // 本地即时更新
    setSteps((prev) =>
      prev.map((s) => ({
        ...s,
        status: s.id === stepId ? "active" : s.status === "active" ? "completed" : s.status,
      }))
    )
  }, [taskId])

  // --- 文档检索 ---
  const handleSearch = useCallback(async () => {
    if (!searchInput.trim()) return
    setSearching(true)
    try {
      const body: any = { query: searchInput, keywords: searchInput.split(/\s+/) }
      // 根据检索类型调整参数
      if (searchType === "设备型号") body.model = searchInput
      if (searchType === "故障现象") body.keywords = [...body.keywords, "故障", "异常", "检查"]
      if (searchType === "部件名称") body.keywords = [...body.keywords, "拆卸", "安装", "检查"]

      const res = await fetch(`${API_BASE}/api/search`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      if (res.ok) {
        const data = await res.json()
        setSearchResults(data.results || [])
      }
    } catch {} finally { setSearching(false) }
  }, [searchInput, searchType])

  const handleMountDoc = useCallback((chapter: string) => {
    setMountedDoc(chapter)
    setSearchResults([])
    setSearchInput("")
  }, [])

  // --- 下一步 ---
  const handleNextStep = useCallback(() => {
    const nextId = currentStep + 1
    if (nextId > totalSteps) return
    // 更新本地状态
    setSteps((prev) =>
      prev.map((s) => ({
        ...s,
        status: s.id === currentStep ? "completed" : s.id === nextId ? "active" : s.status,
      }))
    )
    // 同步后端
    fetch(`${API_BASE}/api/tasks/${taskId}/steps/${nextId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "active" }),
    }).catch(() => {})
  }, [currentStep, totalSteps, taskId])

  // --- 顶部搜索 ---
  const handleTopSearch = useCallback((query: string) => {
    setSearchInput(query)
    setSearchType("关键词")
    // 触发检索
    fetch(`${API_BASE}/api/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, keywords: query.split(/\s+/) }),
    }).then(r => r.json()).then(d => setSearchResults(d.results || [])).catch(() => {})
  }, [])

  // --- AI 提问（由 AIAssistant 组件直接调用 /api/chat） ---
  const handleAskQuestion = useCallback((question: string) => {
    console.log(`[frontend] User asked: ${question}`)
  }, [])

  // --- 告警操作 ---
  const handleViewStep = useCallback(() => {
    setHighlightedStep(2)
    setShowAlert(false)
    setTimeout(() => setHighlightedStep(null), 3000)
  }, [])

  const handleDismissAlert = useCallback(() => {
    setShowAlert(false)
    setIsHighRisk(false)
    setSystemStatus("normal")
    setDetectedObjects((prev) =>
      prev.map((obj) => (obj.id === "2" ? { ...obj, status: "warning" as const } : obj))
    )
  }, [])

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <TopBar systemStatus={systemStatus} notificationCount={showAlert ? 1 : 0} onSearch={handleTopSearch} />

      <main className="flex-1 p-4 pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 h-[calc(100vh-8rem)]">
          {/* Left Panel - Video */}
          <div className="lg:col-span-1 min-h-[400px] lg:min-h-0">
            <VideoMonitor
              isHighRisk={isHighRisk}
              detectedObjects={detectedObjects}
              alerts={alertLog}
              videoLabels={videoLabels}
            />
          </div>
          <div className="lg:col-span-1 min-h-[400px] lg:min-h-0">
            <SOPWorkflow steps={steps} highlightedStep={highlightedStep} onStepClick={handleStepClick} />
          </div>
          {/* Right Panel - Search + Chat */}
          <div className="lg:col-span-1 min-h-[400px] lg:min-h-0 flex flex-col gap-3 overflow-hidden">
            {/* 文档检索 */}
            <div className="flex-shrink-0 border border-[#ffffff26] rounded-2xl bg-card/40 backdrop-blur-md overflow-hidden shadow-[0_8px_24px_#0000004d]">
              <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-secondary/30">
                <svg className="w-3.5 h-3.5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <span className="text-xs font-medium">文档知识库检索</span>
                {mountedDoc && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#22c55e]/20 text-[#22c55e] ml-auto max-w-[120px] truncate" title={mountedDoc}>✓ 已挂载</span>
                )}
              </div>
              {/* 视频智能推荐 */}
              {videoLabels.length > 0 && searchResults.length === 0 && !searching && (
                <div className="px-3 py-2 border-b border-border/50">
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <svg className="w-3 h-3 text-[#facc15]" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" /></svg>
                    <span className="text-[10px] text-muted-foreground">视频智能推荐</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {videoLabels.map((label, i) => (
                      <button key={i} onClick={() => { setSearchInput(label); setSearchType("部件名称"); setTimeout(() => { fetch(`${API_BASE}/api/search`, { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ query: label, keywords: [label, "拆卸", "安装", "检查"] }) }).then(r => r.json()).then(d => setSearchResults(d.results || [])) }, 50) }} className="text-[10px] px-2 py-0.5 rounded-full bg-[#facc15]/10 text-[#facc15] border border-[#facc15]/20 hover:bg-[#facc15]/20 transition-colors">{label}</button>
                    ))}
                  </div>
                </div>
              )}
              {/* 搜索栏 */}
              <div className="p-2">
                <div className="flex gap-0">
                  <div className="relative flex-shrink-0">
                    <button onClick={() => setShowSearchDropdown(!showSearchDropdown)} className="h-8 px-2.5 text-xs rounded-l-md bg-secondary border border-border border-r-0 text-muted-foreground hover:text-foreground flex items-center gap-1 whitespace-nowrap">
                      {searchType}<svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                    </button>
                    {showSearchDropdown && (
                      <>
                        <div className="fixed inset-0 z-10" onClick={() => setShowSearchDropdown(false)} />
                        <div className="absolute top-full left-0 mt-1 z-20 w-28 bg-card border border-border rounded-md shadow-lg overflow-hidden">
                          {SEARCH_TYPES.map((t) => (<button key={t} onClick={() => { setSearchType(t); setShowSearchDropdown(false) }} className={`w-full text-left px-2.5 py-1.5 text-xs hover:bg-secondary transition-colors ${searchType === t ? "text-primary bg-primary/10" : "text-muted-foreground"}`}>{t}</button>))}
                        </div>
                      </>
                    )}
                  </div>
                  <input type="text" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && handleSearch()} placeholder={searchType === "设备型号" ? "输入设备型号…" : searchType === "故障现象" ? "描述故障现象…" : "输入检索关键词…"} className="flex-1 h-8 px-2.5 text-xs bg-secondary border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                  <button onClick={handleSearch} disabled={searching} className="h-8 px-3 text-xs rounded-r-md bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 flex-shrink-0">{searching ? "…" : "检索"}</button>
                </div>
              </div>
              {/* 检索结果 */}
              {searchResults.length > 0 && (
                <div className="border-t border-border max-h-[180px] overflow-y-auto">
                  <div className="px-2.5 py-1 text-[10px] text-muted-foreground bg-secondary/20 sticky top-0">找到 {searchResults.length} 个相关文档章节</div>
                  {searchResults.map((r, i) => (
                    <div key={r.id} className="flex items-center gap-2 px-3 py-2 hover:bg-secondary/50 transition-colors border-b border-border/30 last:border-0">
                      <svg className="w-4 h-4 text-primary flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-medium text-foreground truncate">{r.chapter}</div>
                        <div className="text-[10px] text-muted-foreground flex gap-2 mt-0.5"><span>{r.score} 匹配</span>{r.images?.length > 0 && <span className="text-primary">{r.images.length}张插图</span>}</div>
                      </div>
                      <button onClick={() => handleMountDoc(r.chapter)} className="flex-shrink-0 px-2 py-1 text-[10px] rounded bg-primary/20 text-primary hover:bg-primary/30 transition-colors whitespace-nowrap">加载到对话</button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* AI Chat (压缩) */}
            <div className="flex-1 min-h-0">
              <AIAssistant
                currentStepContext={`步骤 ${currentStep}`}
                taskId={taskId}
                currentStep={currentStep}
                onAskQuestion={handleAskQuestion}
                apiBase={API_BASE}
                backendOnline={backendOnline}
                mountedDoc={mountedDoc}
              />
            </div>
          </div>
        </div>
      </main>

      <AlertPopup
        isVisible={showAlert}
        title={alertData.title || "安全风险告警"}
        message={alertData.message || "检测到异常"}
        suggestedAction={alertData.suggestedAction || "请查看相关步骤"}
        onViewStep={handleViewStep}
        onDismiss={handleDismissAlert}
      />

      <TaskStatusBar taskName="摩托车发动机检修作业" currentStep={currentStep} totalSteps={totalSteps} onNextStep={handleNextStep} />
    </div>
  )
}
