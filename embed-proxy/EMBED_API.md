# `/embed` 页面接入文档

## 概述

`/embed` 是面向第三方系统的嵌入式演示文稿生成页面。第三方通过 URL 参数传入大纲数据，用户在页面选择模板后即可一键生成演示文稿。

---

## URL 格式

```
https://<your-domain>/embed?outlines=<base64>&user_id=<uid>&username=<user>&password=<pass>
```

---

## URL 参数说明

### 必填参数

| 参数名 | 类型 | 说明 |
|--------|------|------|
| `outlines` | string | **必填**。幻灯片大纲数组，使用 base64 编码（见下方编码方式）。 |

### 可选参数

| 参数名 | 类型 | 说明 |
|--------|------|------|
| `user_id` | string | 可选。第三方用户标识，仅用于页面展示，不影响功能。 |
| `username` | string | 可选。登录用户名。与 `password` 同时传入时直接用于登录（明文，仅适合内网环境）。 |
| `password` | string | 可选。登录密码。与 `username` 同时传入时直接用于登录（明文，仅适合内网环境）。 |

---

## 认证逻辑

页面加载时按以下顺序完成自动登录：

```
1. 检查当前会话是否已登录
   └─ 已登录 → 直接进入大纲初始化
   └─ 未登录 ↓

2. URL 中是否同时存在 username 和 password？
   ├─ 是 → 直接用 URL 参数调用 POST /api/v1/auth/login 登录
   └─ 否 → 调用 POST /api/embed-auto-login，由服务端读取环境变量完成登录
              ├─ 环境变量 AUTH_USERNAME / AUTH_PASSWORD
              └─ 或 USER_CONFIG_PATH 指定的 JSON 配置文件中的同名字段
```

> **推荐做法**：在服务端配置好 `AUTH_USERNAME` / `AUTH_PASSWORD` 环境变量，URL 中不传凭据，避免密码明文出现在浏览器地址栏和日志中。

---

## outlines 参数编码方式

`outlines` 是一个 JSON 数组，每个元素包含一个 `content` 字段，代表一张幻灯片的内容描述。

### 数据结构

```typescript
type Outline = {
  content: string;  // 该张幻灯片的内容描述
};

type OutlineList = Outline[];
```

### 编码步骤

```javascript
const outlines = [
  { content: "第一张幻灯片：公司介绍与背景" },
  { content: "第二张幻灯片：核心产品功能概览" },
  { content: "第三张幻灯片：市场分析与竞争优势" },
];

// 编码：JSON → encodeURIComponent → btoa（base64）
const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(outlines))));
```

### 解码方式（页面内部）

```javascript
// 页面内部解码（供参考）
const decoded = decodeURIComponent(escape(atob(encoded)));
const outlines = JSON.parse(decoded);
```

> **注意**：URL 传参时 base64 中的 `+` 号可能被浏览器替换为空格，页面已做兼容处理，第三方无需额外处理。

---

## 完整示例

```javascript
const outlines = [
  { content: "封面：2025年度业务汇报" },
  { content: "目录：汇报内容概览" },
  { content: "业务数据：Q1-Q4营收与增长率" },
  { content: "重点项目：三大战略项目进展" },
  { content: "总结与展望：2026年计划" },
];

const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(outlines))));

const url = `https://ppt.yzjy.cn/embed?user_id=user123&outlines=${encoded}`;

// 在 iframe 中嵌入
// <iframe src={url} width="100%" height="100%" />

// 或直接跳转
window.location.href = url;
```

---

## 服务端环境变量（可选配置）

当 URL 不传 `username`/`password` 时，服务端通过以下方式获取默认凭据：

| 环境变量 | 说明 |
|----------|------|
| `AUTH_USERNAME` | 默认登录用户名 |
| `AUTH_PASSWORD` | 默认登录密码 |
| `USER_CONFIG_PATH` | 可选。JSON 配置文件路径，文件内含 `AUTH_USERNAME` / `AUTH_PASSWORD` 字段，优先级低于直接环境变量 |

---

## 错误情况

| 错误信息 | 原因 |
|----------|------|
| 自动登录失败 | 凭据错误，或服务端未配置默认凭据 |
| 缺少 outlines 参数 | URL 中未传入 `outlines` |
| outlines 参数解析失败 | base64 编码格式错误，或内容不是合法的 JSON 数组 |
| 初始化演示文稿失败 | 后端服务异常 |
