"use client"

import { useState } from "react"
import { Search, ImagePlus, Video, Bell, User } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"

interface TopBarProps {
  systemStatus: "normal" | "risk"
  notificationCount: number
  onSearch?: (query: string) => void
}

export function TopBar({ systemStatus, notificationCount, onSearch }: TopBarProps) {
  const [searchText, setSearchText] = useState("")

  const handleSearch = () => {
    if (searchText.trim() && onSearch) {
      onSearch(searchText.trim())
    }
  }

  return (
    <header className="flex items-center justify-between h-16 px-6 bg-card border-b border-border">
      {/* Left: Logo */}
      <div className="flex items-center gap-3">
        <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-primary">
          <svg
            className="w-6 h-6 text-primary-foreground"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
            />
          </svg>
        </div>
        <span className="text-lg font-semibold text-foreground">Smart Maintenance Copilot</span>
      </div>

      {/* Center: Search Bar */}
      <div className="flex-1 max-w-2xl mx-8">
        <div className="relative flex items-center">
          <Search className="absolute left-3 w-5 h-5 text-muted-foreground" />
          <Input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            placeholder="搜索故障、上传图片或描述问题..."
            className="pl-10 pr-24 h-11 bg-secondary border-border text-foreground placeholder:text-muted-foreground"
          />
          <div className="absolute right-2 flex items-center gap-1">
            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground" onClick={handleSearch}>
              <Search className="w-4 h-4" />
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground">
              <ImagePlus className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* Right: User Controls */}
      <div className="flex items-center gap-4">
        {/* Notification Bell */}
        <Button variant="ghost" size="icon" className="relative text-muted-foreground hover:text-foreground">
          <Bell className="w-5 h-5" />
          {notificationCount > 0 && (
            <Badge className="absolute -top-1 -right-1 h-5 w-5 flex items-center justify-center p-0 bg-destructive text-destructive-foreground text-xs">
              {notificationCount}
            </Badge>
          )}
        </Button>

        {/* System Status */}
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-secondary">
          <div
            className={`w-2.5 h-2.5 rounded-full ${
              systemStatus === "normal" ? "bg-[#22c55e]" : "bg-destructive animate-pulse-danger"
            }`}
          />
          <span className="text-sm text-muted-foreground">
            {systemStatus === "normal" ? "系统正常" : "风险警告"}
          </span>
        </div>

        {/* User Avatar */}
        <Avatar className="h-9 w-9 border-2 border-border">
          <AvatarImage src="/avatar.png" alt="用户" />
          <AvatarFallback className="bg-primary text-primary-foreground">
            <User className="w-5 h-5" />
          </AvatarFallback>
        </Avatar>
      </div>
    </header>
  )
}
