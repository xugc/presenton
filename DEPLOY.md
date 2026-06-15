# Presenton 部署文档

## 一、导出镜像（在当前 Windows 机器上操作）

### 1. 确认镜像存在

```bash
docker images presenton-production
```

输出示例：
```
REPOSITORY               TAG       IMAGE ID       CREATED        SIZE
presenton-production     latest    abc123def456   2 hours ago    3.2GB
```

### 2. 导出镜像为 tar 文件

```bash
docker save -o presenton-production.tar presenton-production:latest
```

> 镜像较大（约 3-4GB），导出需要几分钟，完成后在当前目录生成 `presenton-production.tar`。

---

## 二、准备需要传输的文件

以下文件需要一起传到目标服务器：

```
presenton-production.tar          # 镜像文件
docker-compose.deploy.yml         # 部署用 compose 文件（见下方创建步骤）
.env                              # 环境变量配置
servers/
  fastapi/
    templates/                    # 模板目录（只读挂载）
    utils/
      internal_http.py            # 工具文件（只读挂载）
```

建议打包成压缩包一起传输：

```bash
# Windows PowerShell
Compress-Archive -Path servers/fastapi/templates, servers/fastapi/utils/internal_http.py, .env, docker-compose.deploy.yml -DestinationPath presenton-deploy.zip

# 或用 tar（Git Bash / WSL）
tar -czf presenton-deploy.tar.gz .env docker-compose.deploy.yml servers/fastapi/templates servers/fastapi/utils/internal_http.py
```

---

## 三、创建部署用 docker-compose 文件

在项目根目录创建 `docker-compose.deploy.yml`，使用本地镜像而不是重新构建：

```yaml
services:
  production:
    image: presenton-production:latest
    ports:
      - "5000:80"
      - "1455:1455"
    volumes:
      - ./app_data:/app_data
      - ./servers/fastapi/templates:/app/servers/fastapi/templates:ro
      - ./servers/fastapi/utils/internal_http.py:/app/servers/fastapi/utils/internal_http.py:ro
    environment:
      - PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
      - MIGRATE_DATABASE_ON_STARTUP=true
      - CAN_CHANGE_KEYS=${CAN_CHANGE_KEYS}
      - LLM=${LLM}
      - CUSTOM_LLM_URL=${CUSTOM_LLM_URL}
      - CUSTOM_LLM_API_KEY=${CUSTOM_LLM_API_KEY}
      - CUSTOM_MODEL=${CUSTOM_MODEL}
      - TEMPLATE_MODEL=${TEMPLATE_MODEL}
      - TEMPLATE_LLM_URL=${TEMPLATE_LLM_URL}
      - TEMPLATE_LLM_API_KEY=${TEMPLATE_LLM_API_KEY}
      - DISABLE_THINKING=${DISABLE_THINKING}
      - DISABLE_IMAGE_GENERATION=${DISABLE_IMAGE_GENERATION}
      - IMAGE_PROVIDER=${IMAGE_PROVIDER}
      - AUTH_USERNAME=${AUTH_USERNAME}
      - AUTH_PASSWORD=${AUTH_PASSWORD}
      - AUTH_OVERRIDE_FROM_ENV=${AUTH_OVERRIDE_FROM_ENV}
      - RESET_AUTH=${RESET_AUTH:-}
      - DISABLE_ANONYMOUS_TRACKING=true
    restart: unless-stopped
```

---

## 四、配置环境变量（.env 文件）

在目标服务器的部署目录创建 `.env` 文件：

```env
# LLM 配置（必填）
LLM=custom
CUSTOM_LLM_URL=https://api.siliconflow.cn/v1
CUSTOM_LLM_API_KEY=<your-api-key>
CUSTOM_MODEL=Qwen/Qwen3-32B

# 模板生成 LLM（用于自定义模板）
TEMPLATE_MODEL=Qwen/Qwen3-VL-32B-Instruct
TEMPLATE_LLM_URL=https://api.siliconflow.cn/v1
TEMPLATE_LLM_API_KEY=<your-api-key>

# 登录认证（必填）
AUTH_USERNAME=<登录用户名>
AUTH_PASSWORD=<登录密码>
AUTH_OVERRIDE_FROM_ENV=true

# 功能开关
CAN_CHANGE_KEYS=false
DISABLE_THINKING=true
DISABLE_IMAGE_GENERATION=true
IMAGE_PROVIDER=none
DISABLE_ANONYMOUS_TRACKING=true
```

---

## 五、在目标服务器上部署

### 前置要求

- Linux 服务器（Ubuntu 20.04+ / CentOS 7+ 均可）
- 已安装 Docker（≥ 20.10）和 Docker Compose（≥ 2.0）
- 至少 4GB 内存，10GB 可用磁盘空间

### 安装 Docker（如未安装）

```bash
# Ubuntu
curl -fsSL https://get.docker.com | bash
sudo systemctl enable docker
sudo systemctl start docker
# 将当前用户加入 docker 组（避免每次 sudo）
sudo usermod -aG docker $USER
newgrp docker
```

### 部署步骤

```bash
# 1. 将文件上传到服务器（在本地 Windows 执行）
scp presenton-production.tar presenton-deploy.zip user@your-server:/opt/presenton/

# 2. 登录服务器
ssh user@your-server

# 3. 进入部署目录
cd /opt/presenton

# 4. 解压配置文件
unzip presenton-deploy.zip
# 或
tar -xzf presenton-deploy.tar.gz

# 5. 加载镜像（等待 1-3 分钟）
docker load -i presenton-production.tar

# 6. 确认镜像加载成功
docker images presenton-production

# 7. 创建数据目录
mkdir -p app_data

# 8. 启动服务
docker compose -f docker-compose.deploy.yml up -d

# 9. 查看启动日志
docker compose -f docker-compose.deploy.yml logs -f
```

### 验证服务

```bash
# 检查容器状态
docker compose -f docker-compose.deploy.yml ps

# 测试服务是否响应
curl -I http://localhost:5000
```

浏览器访问 `http://<服务器IP>:5000` 应看到登录页面。

---

## 六、配置 Nginx 反向代理（可选）

如需通过域名访问，使用 `embed-proxy` 目录中的 nginx 配置：

```bash
cd /opt/presenton/embed-proxy
docker compose up -d
```

配置文件 `embed-proxy/conf.d/ppt.conf` 将 `ppt.yzjy.cn` 代理到 `localhost:5000`。

确保域名 DNS 已解析到服务器 IP，并在服务器防火墙开放 80 端口。

---

## 七、常用运维命令

```bash
# 进入部署目录
cd /opt/presenton

# 停止服务
docker compose -f docker-compose.deploy.yml down

# 重启服务
docker compose -f docker-compose.deploy.yml restart

# 查看实时日志
docker compose -f docker-compose.deploy.yml logs -f

# 查看容器资源占用
docker stats

# 进入容器调试
docker compose -f docker-compose.deploy.yml exec production bash
```

---

## 八、数据备份

服务的所有数据（数据库、用户上传文件、生成的演示文稿）均存储在 `./app_data` 目录：

```bash
# 备份数据
tar -czf app_data_backup_$(date +%Y%m%d).tar.gz app_data/

# 恢复数据
tar -xzf app_data_backup_20250615.tar.gz
```

---

## 九、更新镜像

当有新版本镜像时：

```bash
# 1. 停止当前服务
docker compose -f docker-compose.deploy.yml down

# 2. 加载新镜像（自动覆盖同名 tag）
docker load -i presenton-production-new.tar

# 3. 重新启动
docker compose -f docker-compose.deploy.yml up -d
```

> `app_data` 目录中的数据不受影响，镜像更新后数据自动迁移（`MIGRATE_DATABASE_ON_STARTUP=true`）。
