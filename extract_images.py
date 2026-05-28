"""
提取 PDF 所有图片 + 图注，建立章节→图片映射。
输出: images/ + image_index.json (含每张图的 caption)
"""
import re
import json
from pathlib import Path
import fitz  # PyMuPDF

PDF_PATH = r"D:\hwarfBlog\ir\摩托车发动机维修手册.pdf"
OUTPUT_DIR = Path(r"D:\irweb\irbackend\images")
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

doc = fitz.open(PDF_PATH)
print(f"PDF: {doc.page_count} 页")

# ============================================================
# Step 1: 页码→章节映射
# ============================================================
page_sections = {}
current_section = "前言"

section_pattern = re.compile(
    r'(第[一二三四五六七八九十百零\d]+章[^\n]*)'
    r'|(\d+(?:\.\d+)*\s+[^\n]{2,50})'
)

for page_num in range(doc.page_count):
    text = doc[page_num].get_text()
    for line in text.split('\n'):
        line = line.strip()
        if not line:
            continue
        m = section_pattern.match(line)
        if m and len(line) > 3 and not line.replace('.', '').replace(' ', '').isdigit():
            current_section = line
            break
    page_sections[page_num] = current_section

print(f"章节映射: {len(page_sections)} 页")

# ============================================================
# Step 2: 提取图片 + 图注
# ============================================================
image_index = {}       # {section: [{file, caption, keywords}]}
image_list = []        # 所有图片的扁平列表
image_count = 0

def extract_caption(page, img_rect, page_text):
    """提取图片附近的文本作为图注。
    策略：找到图片所在区域的文字块，取图片下方最近的1-3行文字作为图注
    """
    # 获取页面上所有文字块（带位置）
    blocks = page.get_text("blocks")  # [(x0,y0,x1,y1, text, block_no, block_type), ...]

    x0, y0, x1, y1 = img_rect
    img_center_y = (y0 + y1) / 2
    img_center_x = (x0 + x1) / 2

    # 找图片正下方最近的文字块
    best_caption = ""
    best_dist = float('inf')

    for block in blocks:
        bx0, by0, bx1, by1, btext, bno, btype = block
        if btype != 0:  # 只取文字块
            continue
        btext = btext.strip()
        if len(btext) < 5:  # 跳过太短的
            continue

        # 文字块在图片下方
        if by0 >= y1:
            dist = by0 - y1
            # 水平重叠度
            overlap = max(0, min(x1, bx1) - max(x0, bx0))
            if overlap > 20 and dist < best_dist:
                best_dist = dist
                best_caption = btext

    # 如果没有找到下方文字，尝试图片上方
    if not best_caption:
        for block in blocks:
            bx0, by0, bx1, by1, btext, bno, btype = block
            if btype != 0:
                continue
            btext = btext.strip()
            if len(btext) < 5:
                continue
            if by1 <= y0:
                dist = y0 - by1
                overlap = max(0, min(x1, bx1) - max(x0, bx0))
                if overlap > 20 and dist < best_dist:
                    best_dist = dist
                    best_caption = btext

    # 清理：取第一行作为简短描述
    if best_caption:
        lines = best_caption.split('\n')
        # 取前2行，总共不超过80字
        result = lines[0].strip()[:80]
        if len(lines) > 1 and len(result) < 40:
            result += " " + lines[1].strip()[:40]
        return result
    return ""


for page_num in range(doc.page_count):
    page = doc[page_num]
    imgs = page.get_images(full=True)
    if not imgs:
        continue

    page_text = page.get_text()
    section = page_sections.get(page_num, "未知")
    safe_section = re.sub(r'[^\w一-鿿\-]', '_', section)[:40]

    for img_idx, img_info in enumerate(imgs):
        xref = img_info[0]
        try:
            base_image = doc.extract_image(xref)
            image_bytes = base_image["image"]
            ext = base_image["ext"]

            if len(image_bytes) < 2000:
                continue

            # 图片在页面上的位置
            img_rect = page.get_image_bbox(img_info)
            caption = extract_caption(page, img_rect, page_text)

            filename = f"p{page_num+1:02d}_{safe_section}_{img_idx+1}.{ext}"
            filepath = OUTPUT_DIR / filename

            with open(filepath, 'wb') as f:
                f.write(image_bytes)

            # 记录
            entry = {
                "file": filename,
                "section": section,
                "caption": caption,
                "page": page_num + 1,
                "refs": re.findall(r'\d+\.\d+(?:\.\d+)?', section),  # 章节号
            }
            if section not in image_index:
                image_index[section] = []
            image_index[section].append(entry)
            image_list.append(entry)
            image_count += 1
            cap_display = caption[:50] if caption else "(无图注)"
            print(f"  [{image_count}] p{page_num+1} {section[:30]} | {cap_display}")

        except Exception as e:
            print(f"  [skip] xref={xref}: {e}")

doc.close()

# ============================================================
# Step 3: 生成索引 JSON
# ============================================================
index_data = {
    "total_images": image_count,
    "sections": {},
    "all_images": image_list,  # 扁平列表，方便后端全局搜索
}

for section, entries in image_index.items():
    index_data["sections"][section] = entries

index_path = OUTPUT_DIR.parent / "image_index.json"
with open(index_path, 'w', encoding='utf-8') as f:
    json.dump(index_data, f, ensure_ascii=False, indent=2)

print(f"\n完成! {image_count} 张图 → {OUTPUT_DIR}")
print(f"索引 → {index_path}")
print(f"覆盖 {len(image_index)} 个章节, {sum(1 for e in image_list if e['caption'])} 张有图注")
