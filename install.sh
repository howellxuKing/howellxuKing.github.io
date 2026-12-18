#!/usr/bin/env bash
# ==============================================================================
# Project: XWarp AI 极速一键部署脚本 (Hysteria 2 混淆版)
# Author: howellxuKing
# Description: 纯 IP + 自签名证书 + Salamander 混淆 + 自动输出客户端 KEY
# ==============================================================================

set -e

RED="\033[31m"
GREEN="\033[32m"
YELLOW="\033[33m"
CYAN="\033[36m"
BOLD="\033[1m"
RESET="\033[0m"

echo -e "${CYAN}${BOLD}"
echo "=========================================================="
echo "          XWarp AI 专线服务端一键部署程序                "
echo "        (Hysteria 2 高速协议 + 纯IP免域名自签名)         "
echo "=========================================================="
echo -e "${RESET}"

# 1. 检查 root 权限
if [[ $EUID -ne 0 ]]; then
   echo -e "${RED}[错误] 请以 root 权限运行此脚本 (例如: sudo bash install.sh)${RESET}"
   exit 1
fi

# 2. 自动探测公网 IPv4
echo -e "${YELLOW}[1/6] 正在获取公网 IPv4 地址...${RESET}"
SERVER_IP=$(curl -4s --connect-timeout 5 https://api.ipify.org || curl -4s --connect-timeout 5 https://ifconfig.me || curl -4s --connect-timeout 5 https://icanhazip.com)
if [[ -z "$SERVER_IP" ]]; then
    read -r -p "未能自动获取到公网 IP，请输入本服务器公网 IP: " SERVER_IP
fi
echo -e "${GREEN}✓ 服务器 IP: ${SERVER_IP}${RESET}"

# 3. 安装必备依赖 (curl, openssl, iptables)
echo -e "${YELLOW}[2/6] 检查系统基础依赖...${RESET}"
if command -v apt-get &>/dev/null; then
    apt-get update -y && apt-get install -y curl openssl iptables
elif command -v yum &>/dev/null; then
    yum install -y curl openssl iptables
fi

# 4. 下载并安装官方原生 Hysteria 2 二进制核心
echo -e "${YELLOW}[3/6] 安装 Hysteria 2 原生协议核心...${RESET}"
mkdir -p /etc/xwarp /usr/local/bin
chmod 700 /etc/xwarp

ARCH=$(uname -m)
case "$ARCH" in
    x86_64) HY2_ARCH="amd64" ;;
    aarch64|arm64) HY2_ARCH="arm64" ;;
    *) echo -e "${RED}[错误] 不支持的 CPU 架构: $ARCH${RESET}"; exit 1 ;;
esac

HY2_VER=$(curl -s "https://api.github.com/repos/apernet/hysteria/releases/latest" | grep '"tag_name":' | sed -E 's/.*"([^"]+)".*/\1/')
if [[ -z "$HY2_VER" ]]; then
    HY2_VER="app/v2.5.1"
fi
echo -e "${GREEN}✓ 核心版本: ${HY2_VER} (${HY2_ARCH})${RESET}"

curl -Lo /usr/local/bin/xwarp-core "https://github.com/apernet/hysteria/releases/download/${HY2_VER}/hysteria-linux-${HY2_ARCH}"
chmod 755 /usr/local/bin/xwarp-core

# 5. 生成 100 年免维护自签名证书 (伪装成 gateway.icloud.com)
echo -e "${YELLOW}[4/6] 生成本地自签名加密证书...${RESET}"
(
  umask 077
  openssl req -x509 -nodes -newkey ec:<(openssl ecparam -name prime256v1) \
    -keyout /etc/xwarp/server.key \
    -out /etc/xwarp/server.crt \
    -days 36500 \
    -subj "/CN=gateway.icloud.com" &>/dev/null
)
chmod 600 /etc/xwarp/server.key
chmod 644 /etc/xwarp/server.crt
echo -e "${GREEN}✓ 自签名证书生成完毕 (有效期 100 年)${RESET}"

# Fresh installs pick an unused UDP port in this inclusive range.
# An existing /etc/xwarp/config.yaml keeps its listen port.
LISTEN_PORT_MIN=20000
LISTEN_PORT_MAX=30000
LISTEN_PORT_TRIES=30

# Return 0 when something is already bound to this local UDP port.
# The optional directory argument reads udp/udp6 tables; the default is /proc/net.
udp_port_in_use() {
    local port="$1"
    local proc_dir="${2:-/proc/net}"
    local hex f saw_proc=0
    printf -v hex '%04X' "$port"
    for f in "$proc_dir/udp" "$proc_dir/udp6"; do
        [[ -r "$f" ]] || continue
        saw_proc=1
        if grep -qiE "^[[:space:]]*[0-9]+:[[:space:]]+[0-9A-Fa-f]+:${hex}[[:space:]]" "$f"; then
            return 0
        fi
    done
    if (( saw_proc == 0 )) && command -v ss &>/dev/null; then
        if ss -H -uln "sport = :${port}" 2>/dev/null | grep -q .; then
            return 0
        fi
    fi
    return 1
}

# Print the listen port from a Hysteria config, or return 1 if it is unusable.
existing_listen_port() {
    local cfg="$1"
    local line port
    line=$(grep -m 1 -E '^[[:space:]]*listen:' "$cfg" || true)
    line="${line%%#*}"
    line="${line//$'\r'/}"
    if [[ "$line" =~ :([1-9][0-9]*)[^0-9]*$ ]]; then
        port="${BASH_REMATCH[1]}"
    else
        return 1
    fi
    if (( port < 1 || port > 65535 )); then
        return 1
    fi
    printf '%s\n' "$port"
}

# Print a free UDP port in LISTEN_PORT_MIN..LISTEN_PORT_MAX, or return 1.
pick_random_listen_port() {
    local proc_dir="${1:-/proc/net}"
    local min="$LISTEN_PORT_MIN"
    local max="$LISTEN_PORT_MAX"
    local tries="$LISTEN_PORT_TRIES"
    local span=$((max - min + 1))
    local try n candidate
    for (( try = 1; try <= tries; try++ )); do
        if n=$(od -An -N4 -tu4 /dev/urandom 2>/dev/null | tr -d '[:space:]') && [[ "$n" =~ ^[0-9]+$ ]]; then
            candidate=$(( min + (10#$n % span) ))
        else
            candidate=$(( min + (RANDOM % span) ))
        fi
        if ! udp_port_in_use "$candidate" "$proc_dir"; then
            printf '%s\n' "$candidate"
            return 0
        fi
    done
    return 1
}

# Set LISTEN_PORT and print one status line.
# Existing configs are kept as-is, including ports outside the random range,
# so an already deployed server keeps listening on the port it was given.
choose_listen_port() {
    local cfg="$1"
    local proc_dir="${2:-/proc/net}"
    local port=""
    if [[ -f "$cfg" ]]; then
        if [[ ! -r "$cfg" ]]; then
            echo -e "${RED}[错误] 无法读取已有配置 ${cfg}。脚本已停止，原配置未改。${RESET}"
            return 1
        fi
        if ! port=$(existing_listen_port "$cfg"); then
            echo -e "${RED}[错误] 已存在 ${cfg}，但没有读到 1-65535 的 listen 端口。脚本已停止，原配置未改。${RESET}"
            return 1
        fi
        LISTEN_PORT="$port"
        echo -e "${GREEN}✓ 检测到已有 XWarp AI 专线，沿用监听端口: ${LISTEN_PORT} (UDP)${RESET}"
        return 0
    fi
    if ! port=$(pick_random_listen_port "$proc_dir"); then
        echo -e "${RED}[错误] 在 ${LISTEN_PORT_MIN}-${LISTEN_PORT_MAX} 内尝试 ${LISTEN_PORT_TRIES} 次后仍没有空闲 UDP 端口。${RESET}"
        return 1
    fi
    LISTEN_PORT="$port"
    echo -e "${GREEN}✓ 已随机选择空闲 UDP 端口: ${LISTEN_PORT}${RESET}"
    return 0
}

# 6. 选择监听端口，并生成高强度密码
# 本机已有配置时沿用 listen 端口；全新安装随机使用 20000-30000 的空闲 UDP 端口。
choose_listen_port "/etc/xwarp/config.yaml" || exit 1
AUTH_PASS=$(openssl rand -base64 16 | tr -dc 'a-zA-Z0-9' | head -c 16)
OBFS_PASS=$(openssl rand -base64 16 | tr -dc 'a-zA-Z0-9' | head -c 16)

# 7. 写入 AI 白名单 ACL 规则 (防止被滥用于其他流量)
# Hysteria 旧版 ACL 的域名后缀写法是 suffix:，不是 domain-suffix:。
# suffix:example.com 匹配该域名及其全部子域名；domain-suffix: 不会命中，
# 流量会落到文件末尾的 reject(all)。不要改成 direct(all)。
# https://v2.hysteria.network/docs/advanced/ACL/
cat > /etc/xwarp/ai_whitelist.acl << 'EOF'
# ==================== XWarp AI 专属白名单 ====================
# Hysteria legacy ACL: suffix: matches the domain and all subdomains.
# 允许主流国外 AI 域名
direct(suffix:openai.com)
direct(suffix:chatgpt.com)
direct(suffix:oaistatic.com)
direct(suffix:oaiusercontent.com)
direct(suffix:anthropic.com)
direct(suffix:claude.ai)
direct(suffix:meta.ai)
direct(suffix:perplexity.ai)
direct(suffix:deepseek.com)
direct(suffix:groq.com)
direct(suffix:midjourney.com)
direct(suffix:suno.com)
direct(suffix:suno.ai)
direct(suffix:cohere.com)
direct(suffix:mistral.ai)
direct(suffix:x.ai)
direct(suffix:grok.com)
direct(suffix:huggingface.co)
direct(suffix:cursor.com)
direct(suffix:cursor.sh)
# 其余非 AI 流量全部阻断 (杜绝违规风险)
reject(all)
EOF
chmod 644 /etc/xwarp/ai_whitelist.acl

# 8. 写入 Hysteria 2 配置文件
echo -e "${YELLOW}[5/6] 写入服务运行配置...${RESET}"
(
umask 077
cat > /etc/xwarp/config.yaml << EOF
listen: :${LISTEN_PORT}

tls:
  cert: /etc/xwarp/server.crt
  key: /etc/xwarp/server.key

obfs:
  type: salamander
  salamander:
    password: ${OBFS_PASS}

auth:
  type: password
  password: ${AUTH_PASS}

acl:
  file: /etc/xwarp/ai_whitelist.acl

masquerade:
  type: proxy
  proxy:
    url: https://gateway.icloud.com
    rewriteHost: true

bandwidth:
  up: 100 mbps
  down: 500 mbps
EOF
)
chmod 600 /etc/xwarp/config.yaml

# 9. 注册系统 Systemd 开机自启服务
cat > /etc/systemd/system/xwarp-hy2.service << 'EOF'
[Unit]
Description=XWarp Hysteria2 Server Service
After=network.target

[Service]
Type=simple
User=root
ExecStart=/usr/local/bin/xwarp-core server --config /etc/xwarp/config.yaml
Restart=on-failure
RestartSec=5s

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable xwarp-hy2 &>/dev/null
if ! systemctl restart xwarp-hy2; then
    echo -e "${RED}[错误] xwarp-hy2 启动失败。最近日志：${RESET}"
    journalctl -u xwarp-hy2 -n 40 --no-pager || true
    exit 1
fi
sleep 2
if ! systemctl is-active --quiet xwarp-hy2; then
    echo -e "${RED}[错误] xwarp-hy2 未能保持运行。最近日志：${RESET}"
    journalctl -u xwarp-hy2 -n 40 --no-pager || true
    exit 1
fi
echo -e "${GREEN}✓ xwarp-hy2 服务已启动${RESET}"

# 10. 放行防火墙端口 (UDP)
if command -v ufw &>/dev/null && ufw status | grep -q "active"; then
    ufw allow ${LISTEN_PORT}/udp &>/dev/null
elif command -v firewall-cmd &>/dev/null && systemctl is-active firewalld &>/dev/null; then
    firewall-cmd --add-port=${LISTEN_PORT}/udp --permanent &>/dev/null
    firewall-cmd --reload &>/dev/null
fi

# 11. 生成客户端专用标准连接和 XWARP-KEY
RAW_URI="hy2://${AUTH_PASS}@${SERVER_IP}:${LISTEN_PORT}/?insecure=1&sni=gateway.icloud.com&obfs=salamander&obfs-password=${OBFS_PASS}#XWarp-AI"
XWARP_KEY="XWARP://$(echo -n "$RAW_URI" | base64 -w 0)"

# 12. 保存配置备份到本地（含认证信息，仅 root 可读）
(
umask 077
cat > /etc/xwarp/client_info.txt << EOF
==================== XWarp 客户节点信息 ====================
服务器 IP: ${SERVER_IP}
服务端口: ${LISTEN_PORT} (UDP)
认证密码: ${AUTH_PASS}
混淆密码: ${OBFS_PASS}
SNI 伪装: gateway.icloud.com
跳过证书: insecure=1 (自签名模式)

原生 URI 链接:
${RAW_URI}

XWarp 专属激活 KEY:
${XWARP_KEY}
============================================================
EOF
)
chmod 600 /etc/xwarp/client_info.txt

# 13. 打印精美发货卡片
echo ""
echo -e "${GREEN}${BOLD}==============================================================${RESET}"
echo -e "${GREEN}${BOLD}           🎉 XWarp AI 专线服务器部署成功！                  ${RESET}"
echo -e "${GREEN}${BOLD}==============================================================${RESET}"
echo -e " 协议模式: ${CYAN}Hysteria 2 (UDP 高速混淆 + 纯IP自签名)${RESET}"
echo -e " 分流策略: ${CYAN}仅限国外主流 AI (ChatGPT / Claude 等)，其余全拦截${RESET}"
echo -e " 节点备份: ${CYAN}/etc/xwarp/client_info.txt${RESET}"
echo -e " 云防火墙: ${YELLOW}请在云厂商安全组放行 UDP ${LISTEN_PORT}。本机 ufw/firewalld 放行不能代替安全组，未放行时客户端无法连接。${RESET}"
echo ""
echo -e "${BOLD}------------------ 【直接发给客户的激活码】 ------------------${RESET}"
echo -e "${YELLOW}${BOLD}${XWARP_KEY}${RESET}"
echo -e "${BOLD}--------------------------------------------------------------${RESET}"
echo ""
echo -e "通用原生链接 (导入 Clash / v2rayN 等备用):"
echo -e "${CYAN}${RAW_URI}${RESET}"
echo -e "${GREEN}==============================================================${RESET}"
echo ""
