---
title: xwarp 面板
description: 开源的多用户代理管理面板，以及 Windows 上的「XWarp AI 专线」客户端。这是目前最完整、可以公开访问的 Xwarp 产品。
status: 使用中
statusDetail: 开源，可公开使用
order: 1
featured: true
tags:
  - 开源
  - 面板
  - Windows 客户端
links:
  - label: 产品介绍
    href: https://aba.xwarp.cc
  - label: 客户端下载
    href: https://github.com/howellxuKing/xwarp-client/releases/latest
  - label: 后端仓库
    href: https://github.com/howellxuKing/xwarp
  - label: 前端仓库
    href: https://github.com/howellxuKing/xwarp-ui
  - label: 安装脚本
    href: https://github.com/howellxuKing/xwarp-install
---

xwarp 面板是一套开源的多用户代理管理面板，也是目前最完整的公开产品。后端用 Go 编写，管理界面用 Vue，仓库以 MIT 许可公开。代码在 [Trojan Panel](https://github.com/trojanpanel) 的基础上做了定制。

面板用来管理节点、用户、流量和到期，并下发订阅。管理界面有黑白两套主题。安装和升级以公开仓库里的说明为准。

## 从哪里进入

产品介绍在 [aba.xwarp.cc](https://aba.xwarp.cc)。

源码分成三个仓库：

- [howellxuKing/xwarp](https://github.com/howellxuKing/xwarp)：Go 后端
- [howellxuKing/xwarp-ui](https://github.com/howellxuKing/xwarp-ui)：Vue 管理界面
- [howellxuKing/xwarp-install](https://github.com/howellxuKing/xwarp-install)：面板的一键安装脚本

## Windows 客户端

桌面客户端名为「XWarp AI 专线」。在 [GitHub Releases](https://github.com/howellxuKing/xwarp-client/releases/latest) 下载最新的 Windows 压缩包，完整解压后运行 `XWarp.exe`，再输入服务端给出的激活码。本站不公布激活码。

## 本站上的安装脚本

`https://xwarp.cc/install.sh` 是「XWarp AI 专线」服务端的一键脚本。面板的安装脚本在 [xwarp-install](https://github.com/howellxuKing/xwarp-install) 仓库。两份脚本各自保留，原来的用法不变：

```bash
curl -fsSL https://xwarp.cc/install.sh | bash
```
