"""
irbackend — 设备检修知识检索与作业系统后端
FastAPI + TF-IDF 向量检索 + DeepSeek RAG
单文件覆盖：文档向量化 / RAG 检索 / AI 对话 / SOP 任务 / 告警 WebSocket

依赖: pip install fastapi uvicorn openai PyMuPDF scikit-learn
（全部零额外下载，不依赖 HuggingFace / ChromaDB）
"""

import os
import re
import json
import pickle
import argparse
from pathlib import Path
from typing import Optional

import fitz  # PyMuPDF
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from openai import OpenAI

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import uvicorn

# ============================================================
# 配置
# ============================================================
BASE_DIR = Path(__file__).parent
PDF_PATH = Path(r"D:\hwarfBlog\ir\摩托车发动机维修手册.pdf")
INDEX_PATH = BASE_DIR / "tfidf_index.pkl"  # 持久化索引

# DeepSeek API 配置（命令行参数或环境变量覆盖）
DEEPSEEK_API_KEY = os.environ.get("DEEPSEEK_API_KEY", "")
DEEPSEEK_BASE_URL = os.environ.get("DEEPSEEK_BASE_URL", "https://api.deepseek.com")
DEEPSEEK_MODEL = os.environ.get("DEEPSEEK_MODEL", "deepseek-chat")

# Chunk 配置
CHUNK_MAX_CHARS = 800    # 每块最大字符数
CHUNK_OVERLAP = 80       # 块间重叠字符数

# ============================================================
# FastAPI 应用
# ============================================================
app = FastAPI(title="设备检修知识检索与作业系统 API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ============================================================
# 全局状态（延迟初始化）
# ============================================================
_vectorizer: Optional[TfidfVectorizer] = None
_tfidf_matrix = None   # TF-IDF 矩阵
_chunks: list[dict] = []  # [{"id": ..., "text": ..., "chapter": ...}]
deepseek_client: Optional[OpenAI] = None


def get_llm() -> OpenAI:
    global deepseek_client
    if deepseek_client is None:
        deepseek_client = OpenAI(
            api_key=DEEPSEEK_API_KEY,
            base_url=DEEPSEEK_BASE_URL,
        )
    return deepseek_client

# ============================================================
# PDF 解析与分块
# ============================================================


def extract_pdf_text(pdf_path: str) -> str:
    """用 PyMuPDF 提取 PDF 全文"""
    doc = fitz.open(pdf_path)
    pages = []
    for page in doc:
        text = page.get_text()
        if text.strip():
            pages.append(text.strip())
    doc.close()
    return "\n\n".join(pages)


def chunk_by_chapters(full_text: str) -> list[dict]:
    """按章节分块，过长章节滑动切分"""
    chapter_pattern = re.compile(
        r'(第[一二三四五六七八九十百零\d]+章\s*[^\n]*)'
    )
    parts = chapter_pattern.split(full_text)

    chunks = []
    current_chapter = "前言"

    for part in parts:
        part = part.strip()
        if not part:
            continue
        if chapter_pattern.match(part):
            current_chapter = part
        else:
            sub = _split_long_text(part, current_chapter)
            chunks.extend(sub)

    return chunks


def _split_long_text(text: str, chapter_title: str) -> list[dict]:
    """滑动分块"""
    chunks = []
    text = text.strip()
    if not text:
        return chunks

    start = 0
    chunk_idx = 0
    while start < len(text):
        end = start + CHUNK_MAX_CHARS
        chunk_text = text[start:end]
        chunk_id = f"{chapter_title}_{chunk_idx}" if chunk_idx > 0 else chapter_title
        chunks.append({
            "id": chunk_id,
            "text": chunk_text,
            "chapter": chapter_title,
        })
        start = end - CHUNK_OVERLAP
        if start >= len(text):
            break
        chunk_idx += 1

    return chunks


def build_index(pdf_path: str = None) -> dict:
    """构建 TF-IDF 索引并持久化到磁盘"""
    global _vectorizer, _tfidf_matrix, _chunks

    if pdf_path is None:
        pdf_path = str(PDF_PATH)

    print(f"[ingest] 读取 PDF: {pdf_path}")
    full_text = extract_pdf_text(pdf_path)
    print(f"[ingest] 提取 {len(full_text):,} 字符")

    _chunks = chunk_by_chapters(full_text)
    print(f"[ingest] 分块 {len(_chunks)} 块")

    texts = [c["text"] for c in _chunks]

    print("[ingest] 构建 TF-IDF 向量...")
    _vectorizer = TfidfVectorizer(
        analyzer="char_wb",
        ngram_range=(2, 4),
        max_features=4096,
        lowercase=False,
    )
    _tfidf_matrix = _vectorizer.fit_transform(texts)
    print(f"[ingest] 词汇量: {len(_vectorizer.vocabulary_):,}")

    # 持久化
    with open(INDEX_PATH, "wb") as f:
        pickle.dump({
            "vectorizer": _vectorizer,
            "matrix": _tfidf_matrix,
            "chunks": _chunks,
        }, f)
    print(f"[ingest] 索引已保存到 {INDEX_PATH}")

    return {"status": "ok", "chunks": len(_chunks), "vocabulary": len(_vectorizer.vocabulary_)}


def load_index() -> bool:
    """从磁盘加载已构建的索引，失败返回 False"""
    global _vectorizer, _tfidf_matrix, _chunks

    if not INDEX_PATH.exists():
        return False

    print(f"[index] 加载索引 {INDEX_PATH}")
    with open(INDEX_PATH, "rb") as f:
        data = pickle.load(f)
    _vectorizer = data["vectorizer"]
    _tfidf_matrix = data["matrix"]
    _chunks = data["chunks"]
    print(f"[index] 已加载 {len(_chunks)} 块")
    return True


def rag_search(query: str, top_k: int = 5) -> list[str]:
    """TF-IDF 检索，返回最相关的文档片段"""
    if _vectorizer is None or _tfidf_matrix is None:
        return ["（知识库未初始化，请先执行 --ingest）"]

    if _tfidf_matrix.shape[0] == 0:
        return ["（知识库为空）"]

    query_vec = _vectorizer.transform([query])
    scores = cosine_similarity(query_vec, _tfidf_matrix).flatten()
    top_indices = scores.argsort()[-top_k:][::-1]

    results = []
    for idx in top_indices:
        if scores[idx] > 0.01:  # 过滤低相关度
            results.append(_chunks[idx]["text"])

    return results if results else [_chunks[0]["text"]]


def build_rag_prompt(query: str, contexts: list[str], current_step: str = "") -> str:
    """构建发给 LLM 的 system prompt"""
    context_text = "\n\n---\n\n".join(contexts)

    return f"""你是一位经验丰富的摩托车发动机维修专家。请根据以下《摩托车发动机维修手册》的内容回答用户问题。

## 维修手册参考内容
{context_text}

## 回答要求
1. 严格依据上述手册内容作答，不要编造
2. 如果手册中没有相关信息，请明确说明"手册中未提及此内容"
3. 回答要具体、步骤化，包含必要的数值和参数
4. 如果涉及安全风险，务必强调注意事项
5. 使用中文回答

当前检修进度：{current_step if current_step else "未知"}"""


def chat_with_rag(query: str, history: list[dict] = None, current_step: str = "") -> dict:
    """完整的 RAG 对话流程"""
    # 1. 检索
    contexts = rag_search(query, top_k=5)

    # 2. 构建 prompt
    system_prompt = build_rag_prompt(query, contexts, current_step)
    messages = [{"role": "system", "content": system_prompt}]

    if history:
        messages.extend(history[-10:])
    messages.append({"role": "user", "content": query})

    # 3. 调 LLM
    llm = get_llm()
    try:
        response = llm.chat.completions.create(
            model=DEEPSEEK_MODEL,
            messages=messages,
            temperature=0.3,
            max_tokens=1024,
        )
        answer = response.choices[0].message.content
    except Exception as e:
        answer = f"AI 服务暂时不可用，请稍后重试。错误信息：{str(e)}"

    return {
        "answer": answer,
        "sources": [ctx[:150] + "..." for ctx in contexts],
        "model": DEEPSEEK_MODEL,
    }

# ============================================================
# Pydantic 模型
# ============================================================


class ChatRequest(BaseModel):
    messages: list[dict]
    context: Optional[dict] = None


class ChatResponse(BaseModel):
    answer: str
    sources: list[str]
    model: str


class SOPStep(BaseModel):
    id: int
    title: str
    instruction: str
    tools: list[str]
    risk: str
    status: str
    details: Optional[str] = None


class TaskItem(BaseModel):
    id: int
    name: str
    steps: list[SOPStep]
    currentStep: int


# ============================================================
# API 路由
# ============================================================


@app.get("/api/health")
async def health():
    return {
        "status": "ok",
        "indexed": len(_chunks) > 0,
        "documents": len(_chunks),
        "model": DEEPSEEK_MODEL,
        "api_configured": bool(DEEPSEEK_API_KEY),
    }


@app.get("/api/status")
async def status():
    return {
        "ready": len(_chunks) > 0,
        "document_count": len(_chunks),
        "api_configured": bool(DEEPSEEK_API_KEY),
    }


@app.post("/api/ingest")
async def api_ingest():
    """手动触发 PDF 重新索引"""
    try:
        result = build_index()
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"索引构建失败: {str(e)}")


@app.post("/api/chat", response_model=ChatResponse)
async def api_chat(req: ChatRequest):
    """RAG 对话接口"""
    if not DEEPSEEK_API_KEY:
        raise HTTPException(status_code=503, detail="DeepSeek API Key 未配置")

    user_msg = ""
    history = []
    for msg in req.messages:
        if msg.get("role") == "user":
            user_msg = msg.get("content", "")
        history.append(msg)

    if not user_msg:
        raise HTTPException(status_code=400, detail="消息为空")

    step_info = ""
    if req.context:
        step_info = f"步骤 {req.context.get('currentStep', '?')} / 任务 {req.context.get('taskId', '?')}"

    result = chat_with_rag(user_msg, history[:-1], step_info)
    return result


# ---- SOP 任务接口（演示用内存存储）----

_demo_tasks: list[TaskItem] = [
    TaskItem(
        id=1,
        name="摩托车发动机检修作业",
        currentStep=2,
        steps=[
            SOPStep(id=1, title="安全检查与准备",
                    instruction="断开电源，确保发动机完全冷却，准备检修工具与维修手册",
                    tools=["防护手套", "工具套装", "电压表"], risk="danger",
                    status="completed",
                    details="操作前必须确认发动机已停机冷却至少30分钟。检查工作区域通风良好，灭火器在位。穿戴好防护手套和护目镜，按手册第一章「安全操作规范」逐项确认。"),
            SOPStep(id=2, title="发动机外部拆卸",
                    instruction="按顺序拆卸：排气管 → 化油器 → 缸盖罩 → 气缸盖",
                    tools=["套筒扳手", "十字螺丝刀", "扭力扳手"], risk="danger",
                    status="active",
                    details="严格按手册第二章「发动机拆卸」顺序操作。拆卸缸盖螺栓时须按对角线顺序分2-3次均匀松开，防止缸盖变形。拆下的零件按顺序摆放于零件盘并标记编号。"),
            SOPStep(id=3, title="零部件检查与测量",
                    instruction="检查活塞、气缸壁、活塞环、气门等关键部件磨损情况并记录数据",
                    tools=["游标卡尺", "千分尺", "内径百分表"], risk="caution",
                    status="pending",
                    details="按手册第三章「检查与测量」标准执行。气缸内径测量取上中下三个位置、相互垂直两个方向共6个数据，椭圆度≤0.05mm。活塞环端隙标准值0.15-0.35mm。"),
            SOPStep(id=4, title="维修与更换作业",
                    instruction="根据检查结果更换磨损超差部件，清理积碳，研磨气门",
                    tools=["活塞环拆卸钳", "气门研磨膏", "化油器清洗剂"], risk="caution",
                    status="pending",
                    details="按手册第四章「维修作业」指引：活塞环磨损超差须成套更换，安装时环口错开120°。气门研磨使用粗→中→细三级研磨膏。所有密封垫片一次性更换。"),
            SOPStep(id=5, title="发动机组装",
                    instruction="按标准力矩组装：气缸 → 缸盖 → 化油器 → 排气管",
                    tools=["扭力扳手", "密封垫片", "螺纹紧固胶"], risk="danger",
                    status="pending",
                    details="按手册第五章「发动机组装」标准力矩拧紧。缸盖螺栓力矩18-22N·m，分2-3次对角均匀拧紧。正时链条安装须对准正时标记。安装完成后手动盘车确认运转顺畅。"),
            SOPStep(id=6, title="试车与调试",
                    instruction="启动发动机，检查运转状态，调整怠速与混合比",
                    tools=["转速表", "混合比调节螺丝刀", "听诊器"], risk="none",
                    status="pending",
                    details="按手册第六章「测试与调整」执行。首次启动前确认机油加注到位。启动后观察排烟颜色：蓝烟=烧机油，黑烟=混合气过浓。热机后调整怠速至1400±100rpm。"),
        ],
    )
]


@app.get("/api/tasks")
async def get_tasks():
    return _demo_tasks


@app.get("/api/tasks/{task_id}")
async def get_task(task_id: int):
    for t in _demo_tasks:
        if t.id == task_id:
            return t
    raise HTTPException(status_code=404, detail="任务不存在")


@app.put("/api/tasks/{task_id}/steps/{step_id}")
async def update_step(task_id: int, step_id: int, body: dict):
    for t in _demo_tasks:
        if t.id == task_id:
            for s in t.steps:
                if s.id == step_id:
                    s.status = body.get("status", s.status)
                    if s.status == "active":
                        t.currentStep = step_id
                    return {"ok": True, "step": s}
    raise HTTPException(status_code=404, detail="步骤不存在")


# ---- WebSocket ----

@app.websocket("/ws/alerts")
async def ws_alerts(ws: WebSocket):
    await ws.accept()
    import asyncio
    try:
        while True:
            await ws.send_json({
                "type": "status",
                "title": "系统运行正常",
                "message": "当前无异常告警",
                "suggestedAction": "",
                "timestamp": "",
            })
            await asyncio.sleep(10)
    except WebSocketDisconnect:
        pass


@app.websocket("/ws/detections")
async def ws_detections(ws: WebSocket):
    await ws.accept()
    import asyncio
    import random
    objects = [
        {"id": "1", "label": "操作员", "status": "safe", "x": 20, "y": 30, "width": 25, "height": 45},
        {"id": "2", "label": "气缸盖", "status": "warning", "x": 55, "y": 25, "width": 20, "height": 30},
        {"id": "3", "label": "工具箱", "status": "safe", "x": 75, "y": 60, "width": 15, "height": 20},
    ]
    try:
        while True:
            for obj in objects:
                obj["x"] = max(0, min(85, obj["x"] + random.uniform(-1, 1)))
                obj["y"] = max(0, min(85, obj["y"] + random.uniform(-0.5, 0.5)))
            await ws.send_json(objects)
            await asyncio.sleep(0.5)
    except WebSocketDisconnect:
        pass


# ============================================================
# 入口
# ============================================================

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="irbackend — 设备检修知识检索与作业系统")
    parser.add_argument("--ingest", action="store_true", help="启动前先重建 PDF 索引")
    parser.add_argument("--api-key", type=str, default="", help="DeepSeek API Key")
    parser.add_argument("--model", type=str, default="deepseek-chat", help="模型名称")
    parser.add_argument("--port", type=int, default=8001, help="监听端口")
    parser.add_argument("--host", type=str, default="0.0.0.0", help="监听地址")
    args = parser.parse_args()

    if args.api_key:
        DEEPSEEK_API_KEY = args.api_key
    if args.model:
        DEEPSEEK_MODEL = args.model

    # 索引初始化
    if args.ingest:
        if not DEEPSEEK_API_KEY:
            print("[warn] 未设置 API Key，AI 对话将不可用")
        build_index()
    else:
        if not load_index():
            print("[init] 未找到索引，正在自动构建...")
            build_index()

    # 状态报告
    print(f"[serve] 文档: {len(_chunks)} 块")
    print(f"[serve] API Key: {'已配置' if DEEPSEEK_API_KEY else '未配置'}")
    print(f"[serve] 模型: {DEEPSEEK_MODEL}")
    print(f"[serve] 启动服务 http://{args.host}:{args.port}")

    if not DEEPSEEK_API_KEY:
        print("[warn] /api/chat 不可用，设置方法：--api-key <key> 或环境变量 DEEPSEEK_API_KEY")

    uvicorn.run(app, host=args.host, port=args.port)
