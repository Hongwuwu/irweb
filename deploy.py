"""
一键部署脚本：上传前端 + 后端到 ir.hwarkm.com
用法: python deploy.py
"""
import os
import sys
import time
import paramiko

# ============================================================
# 配置
# ============================================================
SERVER = "47.122.144.76"
USER = "root"
PASSWORD = "Joyyang"

FRONTEND_DIR = r"D:\irweb\webapp\out"
BACKEND_FILE = r"D:\irweb\irbackend\main.py"
INDEX_FILE = r"D:\irweb\irbackend\tfidf_index.pkl"

# 服务器路径（需根据实际 Nginx 配置调整）
REMOTE_FRONTEND = "/var/www/irweb"      # ir.hwarkm.com 静态文件
REMOTE_BACKEND = "/opt/irbackend"        # 后端程序
REMOTE_VENV = "/opt/irbackend/venv"

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
sftp = None


def shell(cmd: str, show: bool = True) -> tuple:
    """执行远程命令"""
    if show:
        print(f"  $ {cmd[:120]}")
    stdin, stdout, stderr = ssh.exec_command(cmd)
    out = stdout.read().decode("utf-8", errors="replace")
    err = stderr.read().decode("utf-8", errors="replace")
    if err and "WARNING" not in err and "warning" not in err:
        if show:
            print(f"  [stderr] {err[:200]}")
    return out, err


def upload(local: str, remote: str):
    """上传文件或目录"""
    if os.path.isdir(local):
        print(f"  [upload] {local} -> {remote}/")
        # 确保远程目录存在
        try:
            sftp.stat(remote)
        except FileNotFoundError:
            shell(f"mkdir -p {remote}")
        # 递归上传
        for root, dirs, files in os.walk(local):
            rel = os.path.relpath(root, local)
            remote_dir = remote if rel == "." else f"{remote}/{rel}".replace("\\", "/")
            try:
                sftp.stat(remote_dir)
            except FileNotFoundError:
                shell(f"mkdir -p {remote_dir}")
            for f in files:
                src = os.path.join(root, f).replace("\\", "/")
                dst = f"{remote_dir}/{f}".replace("\\", "/")
                sftp.put(src, dst)
    else:
        print(f"  [upload] {local} -> {remote}")
        parent = os.path.dirname(remote).replace("\\", "/")
        try:
            sftp.stat(parent)
        except FileNotFoundError:
            shell(f"mkdir -p {parent}")
        sftp.put(local, remote)


def main():
    global sftp

    print("=" * 60)
    print("irweb 一键部署")
    print("=" * 60)

    # 1. 连接
    print("\n[1/7] 连接服务器...")
    try:
        ssh.connect(SERVER, username=USER, password=PASSWORD, timeout=15)
        sftp = ssh.open_sftp()
        print("  连接成功")
    except Exception as e:
        print(f"  连接失败: {e}")
        return

    # 2. 查找 Nginx 配置
    print("\n[2/7] 查找 ir.hwarkm.com 的 Nginx 配置...")
    out, _ = shell("grep -rl 'ir.hwarkm\|ir\.hwarkm\|server_name.*ir' /etc/nginx/ 2>/dev/null | head -5")
    nginx_configs = [l.strip() for l in out.split("\n") if l.strip()]

    if nginx_configs:
        for nc in nginx_configs:
            print(f"  找到: {nc}")
            cfg, _ = shell(f"cat {nc} | grep -E 'root|proxy_pass|server_name' | head -20", show=False)
            for line in cfg.split("\n"):
                if line.strip():
                    print(f"    {line.strip()}")
    else:
        print("  未找到 ir.hwarkm.com 配置，请手动确认 Nginx 设置")

    # 3. 上传前端
    print(f"\n[3/7] 上传前端到 {REMOTE_FRONTEND}...")
    shell(f"mkdir -p {REMOTE_FRONTEND}")
    shell(f"rm -rf {REMOTE_FRONTEND}/* 2>/dev/null")
    upload(FRONTEND_DIR, REMOTE_FRONTEND)

    # 验证
    out, _ = shell(f"ls {REMOTE_FRONTEND}/index.html 2>/dev/null && echo OK")
    if "OK" in out:
        print("  前端上传成功")
    else:
        print("  ⚠ 前端上传验证失败!")

    # 4. 上传后端
    print(f"\n[4/7] 上传后端到 {REMOTE_BACKEND}...")
    shell(f"mkdir -p {REMOTE_BACKEND}")
    upload(BACKEND_FILE, f"{REMOTE_BACKEND}/main.py")

    # 上传索引文件
    if os.path.exists(INDEX_FILE):
        print(f"  [upload] 索引文件...")
        upload(INDEX_FILE, f"{REMOTE_BACKEND}/tfidf_index.pkl")
    else:
        print("  索引文件不存在，将在服务器上重建")

    # 上传 PDF
    pdf_path = r"D:\hwarfBlog\ir\摩托车发动机维修手册.pdf"
    if os.path.exists(pdf_path):
        print(f"  [upload] PDF 手册...")
        shell(f"mkdir -p {REMOTE_BACKEND}/data")
        upload(pdf_path, f"{REMOTE_BACKEND}/data/摩托车发动机维修手册.pdf")

    # 5. 安装后端依赖
    print("\n[5/7] 安装后端依赖...")
    shell(f"python3 -m venv {REMOTE_VENV}")
    shell(f"{REMOTE_VENV}/bin/pip install fastapi uvicorn openai PyMuPDF scikit-learn -q")
    print("  依赖安装完成")

    # 6. 修改 main.py 中的 PDF 路径（服务器上）
    # 服务器路径用 Linux 格式
    shell(f"sed -i 's|PDF_PATH = Path(r.*|PDF_PATH = Path(\"{REMOTE_BACKEND}/data/摩托车发动机维修手册.pdf\")|' {REMOTE_BACKEND}/main.py")
    print("  PDF 路径已更新")

    # 7. 停止旧进程，构建索引，启动服务
    print("\n[6/7] 启动后端服务...")
    shell("pkill -f 'main.py' 2>/dev/null || true")
    time.sleep(1)

    # 先构建索引（如果还没有）
    out, _ = shell(f"ls {REMOTE_BACKEND}/tfidf_index.pkl 2>/dev/null && echo HAS_INDEX || echo NO_INDEX")
    ingest_flag = "--ingest" if "NO_INDEX" in out else ""

    # 用 nohup 后台启动
    cmd = (
        f"cd {REMOTE_BACKEND} && "
        f"nohup {REMOTE_VENV}/bin/python main.py "
        f"--api-key sk-ca2ba35803054b38a1d20176c0edefa9 "
        f"--model deepseek-chat "
        f"--port 8001 "
        f"{ingest_flag} "
        f"> /var/log/irbackend.log 2>&1 &"
    )
    shell(cmd)
    time.sleep(3)

    # 验证
    out, _ = shell("curl -s http://127.0.0.1:8001/api/health 2>/dev/null || echo 'NOT_RUNNING'")
    if "ok" in out.lower():
        print(f"  后端启动成功! {out.strip()}")
    elif "NOT_RUNNING" in out:
        print("  ⚠ 后端未启动，检查日志:")
        shell("tail -20 /var/log/irbackend.log")
    else:
        print(f"  后端响应异常: {out[:200]}")

    # 7. 配置 Nginx 反向代理
    print("\n[7/7] 检查 Nginx 配置...")
    out, _ = shell("grep -c 'proxy_pass.*8001' /etc/nginx/sites-enabled/irweb 2>/dev/null || echo 0")

    if "0" in out.strip():
        print("  需要在 Nginx 配置中添加 /api 反向代理，请手动添加：")
        print("""
    location /api/ {
        proxy_pass http://127.0.0.1:8001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
    location /ws/ {
        proxy_pass http://127.0.0.1:8001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
        """)
    else:
        print("  Nginx 代理已配置")

    # 重载 Nginx
    out, _ = shell("nginx -t 2>&1 && systemctl reload nginx && echo 'NGINX_OK'")
    if "NGINX_OK" in out:
        print("  Nginx 重载成功")
    else:
        print(f"  Nginx 配置有问题: {out[:300]}")

    # 最终验证
    print("\n" + "=" * 60)
    print("部署完成! 验证:")
    print("=" * 60)
    out, _ = shell("curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8001/api/health")
    print(f"  后端 API: {out.strip()}")
    out, _ = shell("curl -s -o /dev/null -w '%{http_code}' https://ir.hwarkm.com/ 2>/dev/null || echo 'N/A'")
    print(f"  前端页面: {out.strip()}")

    sftp.close()
    ssh.close()


if __name__ == "__main__":
    main()
