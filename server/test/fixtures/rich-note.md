---
title: 分享测试：一篇带图表的笔记
tags: 分享, 图表, markdown
date: Dec 11, 2026
---

# 分享测试：一篇带图表的笔记

这是一段中文正文，用来检查分享页面的排版是否与桌面端一致。The quick brown fox jumps over the lazy dog, and the reading column should stay calm and narrow.

> 引用也应该保持纸面的温度，而不是通用的网页灰。

## 一、脑图

```markmap
# 分享流程
## 桌面端
- 读取本地 .md
- 选择有效期
- POST 到分享服务
## 云端
- 写入 OSS
- 生成随机链接
- 到期或手动撤销
## 浏览器
- 拉取 Markdown
- 同款渲染器
- 只读，无编辑
```

## 二、流程图

```mermaid
flowchart LR
  A[Local .md] --> B[Share API]
  B --> C[(Aliyun OSS)]
  C --> D[Browser reader]
  D -.-> E[Copy / Download]
```

## 三、DOT 图

```dot
digraph Share {
  rankdir=LR;
  node [shape=box, style="rounded,filled", fillcolor="#FEFCF8", color="#C9C6BE"];
  Draft -> Shared;
  Shared -> Expired;
  Shared -> Revoked;
}
```

## 四、表格与代码

| 阶段 | 存储 | 是否公开 |
|---|---|---|
| 创建 | OSS `note.md` | 否 |
| 阅读 | 同源渲染 | 只读 |
| 撤销 | 删除对象 | 立即失效 |

```javascript
const share = await fetch("/api/shares", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ markdown, expiresIn: 86400 }),
});
```

行内代码 `expiresIn` 与 [[另一篇笔记]] 的 wiki 链接也应该有清晰的处理。

## 五、图片

本地图片不会被上传：

![桌面上的一张照片](assets/desk.jpg)

远程图片可以正常显示：

![A remote photo](https://images.unsplash.com/photo-1499750310107-5fef28a66643?w=1200)

- [x] 已完成的任务
- [ ] 未完成的任务
