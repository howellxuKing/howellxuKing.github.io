# Xwarp 项目站

[xwarp.cc](https://xwarp.cc) 的项目展示站。用 [Astro](https://astro.build) 官方 Portfolio 模板的内容集合方式搭建，页面是简体中文。集合名是 `projects`（模板原例是个人作品集 `work`）。

`site` 设为 `https://xwarp.cc`，不设置 `base`。加上路径前缀会弄坏资源链接。

## 命令

需要 Node.js 22.23.4 或更新版本。

| 命令 | 作用 |
| --- | --- |
| `npm install` | 安装依赖 |
| `npm run dev` | 本地预览，默认 <http://localhost:4321> |
| `npm run build` | 构建到 `dist/`，并检查 `CNAME` 与 `install.sh` |
| `npm run preview` | 预览构建结果 |

## 新增一个项目

在 `src/content/projects/` 新建一个 Markdown 文件。文件名就是地址：

`src/content/projects/my-project.md` → `https://xwarp.cc/projects/my-project/`

文首示例：

```md
---
title: 项目名称
description: 首页卡片上的摘要，两句话以内。
status: 使用中
statusDetail: 一句话补充进度
order: 4
featured: false
modest: false
listed: true
screenshot: none
tags:
  - 标签
links:
  - label: 仓库
    href: https://github.com/howellxuKing/example
---

正文从这里开始。用二级标题，不要再写一级标题。
```

- `order` 决定首页顺序，数字小的在前。
- `featured: true` 用深色大卡。`modest: true` 用细的筹备条。两者只改变样式，不改变顺序，也不要同时打开。
- `listed: false` 不出现在首页，也不生成页面。
- 有截图时，把图片放到 `public/projects/`，写上 `image: /projects/文件名.png` 和 `imageAlt`。还没有截图、但需要占位时，设 `screenshot: pending`。
- 链接只写已经可以打开的地址。

大A股票系统先不要加。它还在早期研究，只做模拟，没有公开仓库。以后若写入，不要写模拟收益或业绩数字。

不要写管理端口、订阅令牌或激活码。

## 必须留在站点根目录的文件

- `public/CNAME` 的内容正好是 `xwarp.cc`，没有换行。构建后出现在 `dist/CNAME`。
- `public/install.sh` 原样复制到 `dist/install.sh`，线上地址仍是 <https://xwarp.cc/install.sh>。

`install.sh` 是「XWarp AI 专线」服务端脚本，和 [xwarp-install](https://github.com/howellxuKing/xwarp-install) 里的面板安装脚本不是同一个文件。没有明确理由就不要改它。如果改了，更新 `scripts/verify-dist.mjs` 里的校验值，并在 PR 里说明。

原始标志在 `brand/`。页面使用 `public/brand/` 里裁好的图。

## 调整外观

正式站是深色的 **A · 运行日志**。另外两套完整页面只供对照，不会当成另一套文案：

| 样式 | 地址 |
| --- | --- |
| A 运行日志 | `/`，也可打开 `/preview/runlog/` |
| B 赛博 | `/preview/cyber/` |
| C 开发者工具 | `/preview/pulsar/` |

每套都有首页、关于、三个项目页和一张预览用的 404（`/preview/<样式>/missing/`）。预览页顶上有一条「样式预览」切换条。

颜色和圆角在 `src/styles/global.css`。`[data-style="runlog"]`、`cyber`、`pulsar` 各有一组变量。`--accent` 是 Xwarp 红。

## 预览和部署

本地先看 `npm run dev`。要看和线上一致的结果，运行 `npm run build`，再运行 `npm run preview`。

合并到 `main` 之后，GitHub Actions 用官方的 [withastro/action](https://github.com/withastro/action) 构建并发布。工作流在 `.github/workflows/deploy.yml`，只在 `main` 上运行。打开 pull request 不会发布，也不会覆盖现在的 xwarp.cc。

合并之前，把仓库 Settings → Pages 的 Source 从 “Deploy from a branch”（`main` / 根目录）改成 **GitHub Actions**。当前线上站仍由 `main` 根目录直接发布。如果先合并、设置还没改，GitHub 会把 Astro 源码当成网站，首页和 `/install.sh` 都会坏掉。
