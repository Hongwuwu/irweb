"""
irbackend (stdlib) — 零依赖后端
Python 3.6+ 标准库即可运行，无需 pip install 任何包。
功能：HTTP API + 关键词检索 + DeepSeek API 调用 + WebSocket 模拟
"""
import os
import re
import json
import time
import hashlib
import urllib.request
import urllib.error
import urllib.parse
from http.server import HTTPServer, BaseHTTPRequestHandler
from socketserver import ThreadingMixIn

# ============================================================
# 配置
# ============================================================
API_KEY = os.environ.get("DEEPSEEK_API_KEY", "sk-ca2ba35803054b38a1d20176c0edefa9")
API_BASE = os.environ.get("DEEPSEEK_BASE_URL", "https://api.deepseek.com")
API_MODEL = os.environ.get("DEEPSEEK_MODEL", "deepseek-chat")
LOCAL_LLM_BASE = os.environ.get("LOCAL_LLM_BASE", "http://127.0.0.1:8080")
LOCAL_LLM_MODEL = os.environ.get("LOCAL_LLM_MODEL", "qwen2-1.5b-instruct")
PORT = int(os.environ.get("PORT", "8001"))
IMAGES_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "images")
INDEX_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "image_index.json")

# ============================================================
# 图片索引（章节→图片映射）
# ============================================================
_image_index = {}  # {section_title: {"images": [...], "keywords": [...]}}
try:
    with open(INDEX_PATH, 'r', encoding='utf-8') as f:
        idx = json.load(f)
        _image_index = idx.get("sections", {})
        print(f"[index] 加载图片索引: {idx.get('total_images', 0)} 张图, {len(_image_index)} 个章节")
except Exception as e:
    print(f"[index] 图片索引加载失败: {e}")


def find_images_by_refs(section_refs):
    """根据章节编号列表查找图片（每次最多返回4张，去重）"""
    matched = []
    seen = set()
    for ref in section_refs:
        for section_title, entries in _image_index.items():
            for entry in entries:
                if ref in entry.get("refs", []) or ref in section_title:
                    fname = entry["file"]
                    if fname not in seen:
                        seen.add(fname)
                        matched.append({
                            "type": "image",
                            "src": f"/api/images/{fname}",
                            "caption": entry.get("caption", ""),
                        })
        if len(matched) >= 6:
            break
    return matched[:4]


def intersperse_images(answer_text, user_query=""):
    """将回答文本按段落拆分，在提及章节编号的段落后插入对应图片。
    返回: [{"type":"text","content":"..."}, {"type":"image","src":"...","caption":"..."}, ...]
    """
    # 按双换行分段
    paragraphs = [p.strip() for p in answer_text.split('\n\n') if p.strip()]

    if not _image_index:
        return [{"type": "text", "content": answer_text}]

    blocks = []
    used_images = set()

    for para in paragraphs:
        blocks.append({"type": "text", "content": para})

        # 从段落中提取章节编号
        refs = list(set(re.findall(r'\b(\d+\.\d+)\b', para)))
        if not refs:
            continue

        # 为该段落的章节引用匹配图片
        for img in find_images_by_refs(refs):
            if img["src"] not in used_images:
                used_images.add(img["src"])
                blocks.append(img)

    # 如果没有任何图片被插入，回退：从用户查询匹配
    if not used_images and user_query:
        query_refs = list(set(re.findall(r'\b(\d+\.\d+)\b', user_query)))
        if not query_refs:
            # 尝试关键词匹配
            for section_title, entries in _image_index.items():
                score = 0
                for n in (4, 3, 2):
                    for i in range(len(user_query) - n + 1):
                        if user_query[i:i+n] in section_title:
                            score += n
                if score > 3:  # 有关键词匹配
                    for entry in entries[:2]:
                        img = {"type": "image", "src": f"/api/images/{entry['file']}", "caption": entry.get("caption", "")}
                        if img["src"] not in used_images:
                            used_images.add(img["src"])
                            # 插在第一个段落后
                            blocks.insert(1, img)

    return blocks


# ============================================================
# 文档库（预提取的 PDF 章节内容）
# ============================================================
DOCUMENTS = [
    {
        "id": "ch1",
        "chapter": "第一章 发动机概述",
        "text": """摩托车发动机维修手册

一、火花塞
1.1 拆卸火花塞
1.2 检查火花塞
1.3 安装火花塞
1.4 测量压缩压力

二、起动电机
2.1 起动电机装配部件清单
2.2 拆卸起动电机
2.3 检查起动电机
2.4 安装起动电机

三、气缸头盖
3.1 拆卸气缸头盖
3.2 检查气缸头盖
3.3 安装气缸头盖"""
    },
    {
        "id": "ch2",
        "chapter": "第二章 凸轮轴与气门机构",
        "text": """4.3 凸轮轴
拆卸凸轮轴：
1. 逆时针转动曲轴，使磁电机转子上"T"标记前的刻线与M14×1.5螺塞孔缺口中线对齐，此时进、排气凸轮轴正时链轮上的刻线应与气缸头装配面平齐
2. 拆卸涨紧器
3. 对角均匀拧松凸轮轴座盖螺栓，先取下进气凸轮轴再取下排气凸轮轴
4. 座盖定位销必须放回气缸头对应孔位，不得错放

4.4 气缸头
4.5 气门/气门导管
拆卸：使用气门弹簧压缩器压缩气门弹簧，取下气门锁夹
检查：气门杆外径标准值 进气4.975-4.990mm 排气4.955-4.970mm
气门导管内径标准值 进气5.000-5.012mm 排气5.000-5.012mm
气门与导管间隙标准值 进气0.010-0.037mm 排气0.030-0.057mm

4.6 气门弹簧
检查气门内外弹簧自由长度，外弹簧标准值38.9mm，内弹簧标准值32.2mm"""
    },
    {
        "id": "ch3",
        "chapter": "第三章 气缸与活塞",
        "text": """4.7 气缸头
拆卸气缸头：
1. 对角均匀拧松气缸头螺栓，取下气缸头
2. 拆卸气缸头垫片
检查：
- 气缸头端面平面度 使用直尺和塞尺检查，标准值≤0.05mm
- 气缸头内壁有无刮痕或拉伤

4.8 气缸
拆卸气缸：
1. 对角均匀拧松气缸螺栓
2. 取下气缸及气缸垫片
检查：
- 气缸内径测量取上中下三个位置、相互垂直两个方向共6个数据
- 椭圆度≤0.05mm
- 气缸内径标准值：标准尺寸52.40-52.41mm

4.9 活塞
检查：
- 活塞外径测量位置在活塞销孔上方10mm处
- 活塞与气缸间隙标准值0.020-0.045mm
- 活塞销孔内径标准值15.002-15.008mm

4.10 活塞环
检查活塞环端隙：
- 第一道环 标准值0.15-0.35mm
- 第二道环 标准值0.30-0.50mm
- 油环 标准值0.20-0.70mm
安装活塞环：
- 环口应相互错开120°
- 有标记的一面朝上（R标记为第一道环，2R标记为第二道环）
- 活塞环装入环槽后转动灵活无卡滞"""
    },
    {
        "id": "ch4",
        "chapter": "第四章 离合器与传动",
        "text": """7.1 离合器
离合器装配部件清单：
1 离合器外罩
2 离合器内罩
3 离合器摩擦片 厚度标准值2.92-3.08mm
4 离合器钢片 翘曲度≤0.20mm
5 离合器弹簧 自由长度标准值40.6mm

拆卸离合器：
1. 拆卸离合器外壳盖
2. 拆卸离合器弹簧螺栓
3. 取下离合器压盘、摩擦片和钢片
4. 检查摩擦片厚度和钢片翘曲度

7.2 减速齿轮
拆卸减速齿轮
安装减速齿轮

7.3 磁电机转子离合器分部件
拆卸磁电机转子离合器分部件
检查磁电机转子离合器单向器"""
    },
    {
        "id": "ch5",
        "chapter": "第五章 曲轴与变速箱",
        "text": """8.1 曲轴
检查：
- 曲轴径向跳动 标准值≤0.05mm
- 连杆大头侧隙 标准值0.10-0.35mm
- 连杆小头内径 标准值15.010-15.028mm

8.2 曲轴箱
拆卸曲轴箱：
1. 对角均匀拧松曲轴箱螺栓
2. 使用曲轴箱分离工具分离曲轴箱
3. 注意定位销位置

8.3 变速箱
变速箱装配部件清单
拆卸变速箱
检查变速箱齿轮和轴
安装变速箱

8.4 换挡机构
换挡机构装配部件清单
拆卸换挡机构
检查换挡机构
安装换挡机构"""
    },
    {
        "id": "ch6",
        "chapter": "第六章 发动机组装与调试",
        "text": """9.1 发动机组装
组装顺序：曲轴箱合箱 → 变速箱 → 离合器 → 活塞 → 气缸 → 气缸头 → 凸轮轴 → 气缸头盖

关键力矩值：
- 气缸头螺栓 M8×110 力矩 18-22N·m
- 气缸螺栓 M6×30 力矩 10-14N·m
- 凸轮轴座盖螺栓 力矩 10-14N·m
- 离合器锁紧螺母 力矩 50-60N·m

9.2 正时安装
1. 逆时针转动曲轴对准T标记
2. 确认进排气凸轮轴正时链轮刻线与气缸头装配面平齐
3. 安装正时链条和涨紧器
4. 手动盘车两圈确认正时无误

9.3 试车与调试
1. 加注机油至规定油位
2. 启动发动机前确认各管路连接正确
3. 启动后观察排烟：蓝烟=烧机油 黑烟=混合气过浓 白烟=正常
4. 热机后调整怠速至1400±100rpm
5. 路试3-5km后复紧所有外露螺栓
6. 检查有无漏油、异响"""
    },
]

# ============================================================
# 关键词检索
# ============================================================


def tokenize(text):
    """简单中文分词：按 2-4 字切分"""
    tokens = []
    for n in range(2, 5):
        for i in range(len(text) - n + 1):
            tokens.append(text[i:i + n])
    return tokens


def search(query, top_k=5):
    """关键词匹配检索"""
    query_tokens = set(tokenize(query))

    scored = []
    for doc in DOCUMENTS:
        doc_tokens = set(tokenize(doc["text"]))
        overlap = len(query_tokens & doc_tokens)
        # 加权：出现在章节标题中的词加分
        title_tokens = set(tokenize(doc["chapter"]))
        title_bonus = len(query_tokens & title_tokens) * 2
        score = overlap + title_bonus
        if score > 0:
            scored.append((score, doc))

    scored.sort(key=lambda x: x[0], reverse=True)
    return [doc for _, doc in scored[:top_k]]


def build_prompt(query, contexts, current_step="", mounted_doc=""):
    """构建 system prompt"""
    ctx = "\n\n---\n\n".join(c["text"] for c in contexts)

    # 如果有挂载文档，优先提示
    mounted_info = ""
    if mounted_doc:
        # 在 DOCUMENTS 中查找匹配的章节内容
        for doc in DOCUMENTS:
            if doc["chapter"][:8] in mounted_doc or mounted_doc[:8] in doc["chapter"]:
                mounted_info = f"\n\n## 用户已挂载的文档章节（优先参考）\n{doc['text']}"
                break
        if not mounted_info:
            mounted_info = f"\n\n用户已选择挂载文档章节：{mounted_doc}"

    step_info = f"\n当前检修进度：{current_step}" if current_step else ""

    return f"""你是一位经验丰富的摩托车发动机维修专家。请根据以下《摩托车发动机维修手册》的内容回答用户问题。

## 维修手册参考内容
{ctx}
{mounted_info}

## 回答要求
1. 严格依据上述手册内容作答，不编造
2. 手册中无相关信息时明确说明
3. 回答要具体、步骤化，包含数值和参数
4. 涉及安全风险务必强调注意事项
5. 如果用户已挂载特定文档章节，请优先参考该章节内容
6. 使用中文回答
{step_info}"""


def call_deepseek(messages):
    """调用 DeepSeek API"""
    data = json.dumps({
        "model": API_MODEL,
        "messages": messages,
        "temperature": 0.3,
        "max_tokens": 1024,
    }).encode("utf-8")

    req = urllib.request.Request(
        f"{API_BASE}/v1/chat/completions",
        data=data,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {API_KEY}",
        },
    )
    try:
        resp = urllib.request.urlopen(req, timeout=60)
        body = json.loads(resp.read().decode("utf-8"))
        return body["choices"][0]["message"]["content"]
    except urllib.error.HTTPError as e:
        return f"API 错误 {e.code}: {e.read().decode('utf-8', errors='replace')[:300]}"
    except Exception as e:
        return f"请求失败: {str(e)}"


# ============================================================
# SOP 任务数据
# ============================================================
TASKS = [{
    "id": 1,
    "name": "摩托车发动机检修作业",
    "currentStep": 2,
    "steps": [
        {"id": 1, "title": "安全检查与准备", "instruction": "确认发动机冷却、断电，准备检修工具与维修手册", "tools": ["防护手套", "护目镜", "工具套装", "电压表", "灭火器"], "risk": "danger", "status": "completed", "details": "【操作规范】\n① 确认发动机已停机至少30分钟，触摸缸盖确认温度已降至室温\n② 断开蓄电池负极，电压表确认电路无残留电压\n③ 检查工作区域通风良好，灭火器在位且未过期\n④ 穿戴防护手套、护目镜\n⑤ 按手册第一章逐项确认开工条件\n\n【验收标准】\n✓ 发动机表面温度 < 40°C\n✓ 电压表读数 0V\n✓ 灭火器在绿色区域\n✓ PPE 穿戴齐全"},
        {"id": 2, "title": "发动机外部拆卸", "instruction": "按标准顺序拆卸：排气管 → 化油器 → 缸盖罩 → 气缸盖", "tools": ["套筒扳手组", "螺丝刀", "扭力扳手", "零件盘", "标记笔"], "risk": "danger", "status": "active", "details": "【拆卸顺序】\n① 排气管：松M8螺母，取下排气垫片（一次性件）\n② 化油器：关燃油开关，排空浮子室，断开油门/阻风门拉线\n③ 缸盖罩：对角松开4颗M6螺栓\n④ 气缸盖：分2-3次对角松开8颗M8×110螺栓\n\n【关键力矩】缸盖螺栓18-22N·m\n\n⚠ 拆卸前必须对准正时标记\n⚠ 拆下零件按顺序标记放入零件盘\n⚠ 缸盖垫片为一次性件"},
        {"id": 3, "title": "零部件检查与测量", "instruction": "使用量具检查活塞、气缸壁、活塞环、气门等关键部件的磨损情况", "tools": ["游标卡尺", "千分尺", "内径百分表", "塞尺", "检修记录表"], "risk": "caution", "status": "pending", "details": "【气缸检测】\n内径测上中下3位×2方向=6数据，椭圆度≤0.05mm\n\n【活塞检测】\n活塞外径（销孔上方10mm），与气缸间隙0.020-0.045mm\n\n【活塞环检测】\n一道环端隙0.15-0.35mm，二道环0.30-0.50mm，油环0.20-0.70mm\n\n【气门检测】\n杆外径：进气4.975-4.990mm，排气4.955-4.970mm\n导管间隙：进气0.010-0.037mm，排气0.030-0.057mm\n\n所有数据填入检修记录表，超差项红笔标注"},
        {"id": 4, "title": "维修与更换作业", "instruction": "根据检查结果更换磨损超差部件，清理积碳，研磨气门", "tools": ["活塞环拆卸钳", "气门研磨膏", "清洗剂", "软刮刀", "密封垫片套件"], "risk": "caution", "status": "pending", "details": "【活塞环更换】\n① 用拆卸钳取下旧环\n② 清洁环槽（禁用钢刷）\n③ 装新环：环口错开120°，标记面朝上（R/2R标记）\n\n【气门研磨】\n分粗→中→细三级，密封线1.0-1.5mm，气密性测试确认\n\n【积碳清理】\n软刮刀清理缸盖+活塞顶，禁用钢丝刷\n\n【更换清单】\n✓ 缸盖垫片 ✓ 排气垫片 ✓ O型圈 ✓ 密封垫片套件"},
        {"id": 5, "title": "发动机组装", "instruction": "按标准力矩组装：气缸 → 缸盖 → 正时链条 → 化油器 → 排气管", "tools": ["扭力扳手", "密封垫片套件", "螺纹紧固胶", "机油壶"], "risk": "danger", "status": "pending", "details": "【组装顺序】\n① 新缸垫 → 气缸 → M6×30螺栓对角拧紧\n② 新缸盖垫 → 缸盖 → M8×110分2-3次拧至18-22N·m\n③ 正时链条：对准曲轴T标记+凸轮轴刻线\n④ 涨紧器 → 手动盘车2圈确认\n⑤ 缸盖罩 → 化油器 → 排气管\n\n【关键力矩】\n缸盖螺栓18-22N·m | 气缸螺栓10-14N·m | 凸轮轴座盖10-14N·m\n\n⚠ 正时错齿=发动机严重损坏\n⚠ 密封面涂机油预润滑\n⚠ 装完手动盘车确认无卡滞"},
        {"id": 6, "title": "试车与调试", "instruction": "启动发动机，检查运转状态，调整怠速与混合比，路试验证", "tools": ["转速表", "混合比螺丝刀", "听诊器", "扭力扳手", "验收报告表"], "risk": "none", "status": "pending", "details": "【启动前检查】\n① 机油至规定油位 ② 冷却液到位 ③ 管路检查 ④ 油门手柄灵活\n\n【冷车启动】\n关阻风门启动，暖机3-5min\n观察排烟：蓝=烧机油 黑=过浓 白=正常\n\n【怠速调整】\n热机后怠速1400±100rpm，混合比螺钉调至最平稳\n急加油响应灵敏，回油不熄火\n\n【路试】\n3-5km路试，检查加速/减速/怠速\n路试后复紧外露螺栓，检查漏油异响\n填写验收报告"},
    ],
}]

# ============================================================
# HTTP Handler
# ============================================================


class APIHandler(BaseHTTPRequestHandler):

    def _send(self, code, data, content_type="application/json"):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", f"{content_type}; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_body(self):
        length = int(self.headers.get("Content-Length", 0))
        if length > 0:
            return json.loads(self.rfile.read(length).decode("utf-8"))
        return {}

    def do_OPTIONS(self):
        self._send(200, {})

    def do_GET(self):
        if self.path == "/api/health":
            self._send(200, {
                "status": "ok",
                "documents": len(DOCUMENTS),
                "images": sum(len(v) for v in _image_index.values()),
                "model": API_MODEL,
                "api_configured": bool(API_KEY),
            })
        elif self.path == "/api/status":
            self._send(200, {
                "ready": True,
                "document_count": len(DOCUMENTS),
                "image_count": sum(len(v) for v in _image_index.values()),
                "api_configured": bool(API_KEY),
            })
        elif self.path.startswith("/api/images/"):
            # 服务图片文件
            filename = urllib.parse.unquote(self.path.split("/api/images/")[-1])
            filepath = os.path.join(IMAGES_DIR, filename)
            if os.path.isfile(filepath):
                with open(filepath, 'rb') as f:
                    data = f.read()
                ext = filename.rsplit('.', 1)[-1].lower()
                mime = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "gif": "image/gif"}.get(ext, "image/png")
                self.send_response(200)
                self.send_header("Content-Type", mime)
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "max-age=86400")
                self.end_headers()
                self.wfile.write(data)
            else:
                self._send(404, {"error": "image not found"})
        elif self.path == "/api/tasks":
            self._send(200, TASKS)
        elif re.match(r"^/api/tasks/\d+$", self.path):
            tid = int(self.path.split("/")[-1])
            for t in TASKS:
                if t["id"] == tid:
                    self._send(200, t)
                    return
            self._send(404, {"error": "not found"})
        else:
            self._send(404, {"error": "not found"})

    def _handle_local_chat(self, messages, context):
        """本地 llama.cpp 模型对话 — 速度慢、精度有限，仅用于演示国产 CPU 推理"""
        user_msg = ""
        history = []
        for m in messages:
            if m.get("role") == "user":
                user_msg = m.get("content", "")
            history.append(m)

        if not user_msg:
            self._send(400, {"detail": "empty message"})
            return

        # 复用检索结果（不加图片混排，本地模型不输出章节引用）
        ctx = search(user_msg, top_k=3)
        step_info = ""
        mounted_doc = ""
        if context:
            step_info = f"步骤 {context.get('currentStep', '?')}"
            mounted_doc = context.get('mountedDoc', '')

        prompt = build_prompt(user_msg, ctx, step_info, mounted_doc)
        llm_messages = [{"role": "system", "content": prompt}]
        if history[:-1]:
            llm_messages.extend(history[:-1][-8:])
        llm_messages.append({"role": "user", "content": user_msg})

        print(f"[chat:local] query: {user_msg[:60]}...")

        data = json.dumps({
            "model": LOCAL_LLM_MODEL,
            "messages": llm_messages,
            "temperature": 0.3,
            "max_tokens": 512,
        }).encode("utf-8")

        req = urllib.request.Request(
            f"{LOCAL_LLM_BASE}/v1/chat/completions",
            data=data,
            headers={"Content-Type": "application/json"},
        )
        try:
            resp = urllib.request.urlopen(req, timeout=120)
            body = json.loads(resp.read().decode("utf-8"))
            answer = body["choices"][0]["message"]["content"]
        except Exception as e:
            answer = f"本地模型请求失败: {str(e)}"

        self._send(200, {
            "answer": answer,
            "blocks": [],
            "sources": [c["text"][:150] + "..." for c in ctx],
            "model": LOCAL_LLM_MODEL,
        })

    def do_POST(self):
        if self.path == "/api/chat":
            body = self._read_body()
            messages = body.get("messages", [])
            context = body.get("context", {})
            use_local = body.get("model", "cloud") == "local"

            if use_local:
                self._handle_local_chat(messages, context)
                return

            if not API_KEY:
                self._send(503, {"detail": "API Key not configured"})
                return

            user_msg = ""
            history = []
            for m in messages:
                if m.get("role") == "user":
                    user_msg = m.get("content", "")
                history.append(m)

            if not user_msg:
                self._send(400, {"detail": "empty message"})
                return

            step_info = ""
            mounted_doc = ""
            if context:
                step_info = f"步骤 {context.get('currentStep', '?')}"
                mounted_doc = context.get('mountedDoc', '')

            # 检索 + LLM
            ctx = search(user_msg, top_k=3)
            # 如果有挂载的文档，将其内容优先置于 prompt 中
            prompt = build_prompt(user_msg, ctx, step_info, mounted_doc)

            llm_messages = [{"role": "system", "content": prompt}]
            if history[:-1]:
                llm_messages.extend(history[:-1][-8:])
            llm_messages.append({"role": "user", "content": user_msg})

            print(f"[chat] query: {user_msg[:60]}...")
            answer = call_deepseek(llm_messages)

            # 构建图文混排 blocks
            blocks = intersperse_images(answer, user_msg)

            self._send(200, {
                "answer": answer,
                "blocks": blocks,
                "sources": [c["text"][:150] + "..." for c in ctx],
                "model": API_MODEL,
            })
        elif self.path == "/api/search":
            body = self._read_body()
            query = body.get("query", "")
            model = body.get("model", "")
            keywords = body.get("keywords", [])

            # 关键词 + 型号联合检索
            search_terms = [query] if query else []
            if model:
                search_terms.append(model)
            search_terms.extend(keywords)

            results = []
            seen_ids = set()
            for term in search_terms:
                if not term:
                    continue
                term_tokens = set(tokenize(term))
                for doc in DOCUMENTS:
                    if doc["id"] in seen_ids:
                        continue
                    doc_tokens = set(tokenize(doc["text"]))
                    title_tokens = set(tokenize(doc["chapter"]))
                    overlap = len(term_tokens & doc_tokens)
                    title_match = len(term_tokens & title_tokens) * 2
                    score = overlap + title_match
                    if score > 0:
                        seen_ids.add(doc["id"])
                        # 找匹配该章节的图片
                        imgs = []
                        for st, entries in _image_index.items():
                            if doc["chapter"][:8] in st or st[:8] in doc["chapter"]:
                                for e in entries[:2]:
                                    imgs.append({
                                        "src": f"/api/images/{e['file']}",
                                        "caption": e.get("caption", ""),
                                    })
                        results.append({
                            "id": doc["id"],
                            "chapter": doc["chapter"],
                            "snippet": doc["text"][:200].replace("\n", " "),
                            "score": score,
                            "images": imgs[:2],
                        })

            results.sort(key=lambda x: x["score"], reverse=True)
            self._send(200, {"results": results[:10]})

        elif self.path == "/api/ingest":
            self._send(200, {
                "status": "ok",
                "chunks": len(DOCUMENTS),
                "records": len(DOCUMENTS),
            })
        else:
            self._send(404, {"error": "not found"})

    def do_PUT(self):
        if re.match(r"^/api/tasks/\d+/steps/\d+$", self.path):
            parts = self.path.split("/")
            tid, sid = int(parts[3]), int(parts[5])
            body = self._read_body()
            for t in TASKS:
                if t["id"] == tid:
                    for s in t["steps"]:
                        if s["id"] == sid:
                            s["status"] = body.get("status", s["status"])
                            if s["status"] == "active":
                                t["currentStep"] = sid
                            self._send(200, {"ok": True, "step": s})
                            return
            self._send(404, {"error": "not found"})
        else:
            self._send(404, {"error": "not found"})

    def log_message(self, format, *args):
        pass  # 减少日志输出


class ThreadedServer(ThreadingMixIn, HTTPServer):
    allow_reuse_address = True
    daemon_threads = True


# ============================================================
# 入口
# ============================================================
if __name__ == "__main__":
    print(f"[serve] 文档: {len(DOCUMENTS)} 块")
    print(f"[serve] API Key: {'已配置' if API_KEY else '未配置'}")
    print(f"[serve] 模型: {API_MODEL}")
    print(f"[serve] 启动 http://0.0.0.0:{PORT}")

    server = ThreadedServer(("0.0.0.0", PORT), APIHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.shutdown()
