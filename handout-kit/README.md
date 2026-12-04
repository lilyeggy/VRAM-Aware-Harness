# 用这套样式渲染你的项目文档

`cs329z_assignment1_harness.pdf` 的视觉系统已经抽成一套可复用的 LaTeX 样式。默认示例不是作业骨架，而是一份**普通项目技术报告**：章节、盒子、表格、代码都可以按你的项目增删。

| 文件 | 作用 |
|---|---|
| `report-zh.pdf` | **中文示例**，5 页，当前主推 |
| `report-zh.tex` | 中文示例正文（Project Atlas） |
| `template-zh.tex` | **空白中文模板**，给新 agent 复制使用 |
| `template-zh.pdf` | 模板渲染效果（3 页） |
| `handout-zh.sty` | 中文支持：Fandol 宋体/黑体/楷体 |
| `AGENT_PROMPT.md` | **给新对话 agent 的任务书**，可直接复制 |
| `CONTENT_BRIEF.md` | 项目信息问卷（可选填） |
| `report.pdf` | 英文版，6 页，作为对照 |
| `report.tex` | 英文版正文 |
| `handout.sty` | 样式文件：字体、字号、边距、颜色、盒子 |
| `preview-zh.png` | 中文示例 5 页拼图 |
| `README.md` | 本文件：设计规则 + 使用方法 |

## 0. 拿到新对话里怎么用

1. 把 `handout-kit.zip` 上传到新对话，解压后是 `handout-kit/`；当前工作区里的源码在 `handout/`，两者内容相同。
2. 先让 agent 读 `handout-kit/AGENT_PROMPT.md`，把它当作任务书。
3. 如果项目 README 比较散，先填 `CONTENT_BRIEF.md`；如果 README 很清楚，可以跳过。
4. agent 会先给 5–8 节提纲；你确认后，它复制 `template-zh.tex` 为 `project-report.tex` 并填写。
5. 它用 `tectonic project-report.tex` 编译，交付 `project-report.pdf` 和源码。

一句话版提示词：

> 读 `handout-kit/AGENT_PROMPT.md`，按里面的流程，基于我的项目生成 `project-report.tex`，编译成 `project-report.pdf`。先给提纲，等我确认后再写正文。

中文示例（当前工作区用 `handout/`；解压 zip 后用 `handout-kit/`）：

```bash
cd handout
tectonic report-zh.tex
# 或 xelatex report-zh.tex && xelatex report-zh.tex
```

英文版：

```bash
tectonic report.tex
```

Overleaf：上传 `report-zh.tex`、`handout.sty`、`handout-zh.sty`，Menu → Compiler 选 **XeLaTeX**。

---

## 1. 这次的原则：内容自适应，不套作业骨架

原 PDF 是“17 个 Problem + 评分表”的作业 handout，但你的项目不一定有 Problem 编号、分值、测试阈值。因此模板分成两层：

**固定层（样式）**

- 纸张、边距、字体、字号、行距
- 标题块
- 三种彩色盒子
- 代码、公式、表格、脚注、页码
- 颜色系统

**自由层（内容）**

- 章节数量与顺序
- 每节写什么
- 用不用盒子、用几个
- 有没有评分表、测试表、术语表、附录

`report.tex` 给的是一个“通用技术报告”的参考结构，不是必须遵守的目录。你可以：

- 只保留 3 节；
- 把“Pipelines”改成“Modules”“Experiments”“API”；
- 删掉所有 Callout；
- 把 Example 框换成数据集样例、接口示例、配置示例；
- 把表格换成测试结果、性能对比、任务清单。

样式不会因此失效。

> `handout.sty` 里仍然保留了可选的 `problem` 环境（作业式编号框）。默认报告不使用它；只有你想做“作业/习题”式文档时才需要。

---

## 2. 推荐的项目文档结构

`report.tex` 用的是下面这套通用结构，按需删改：

| 章节 | 写什么 | 可选的视觉元素 |
|---|---|---|
| 1 Overview | 项目是什么、为什么做、目标、范围 | 项目符号列表、蓝色 Callout |
| 2 Architecture | 分层、模块边界、目录结构 | 表格、目录树、蓝色 Callout |
| 3 Modules / Pipelines | 每个核心模块的职责、接口、关键算法 | 公式、代码块、橙色 Callout |
| 4 Implementation / Agent | 主流程、状态、错误处理、关键设计 | 代码块、表格、项目符号 |
| 5 Testing & Evaluation | 测试分层、指标、实验设置 | 表格、项目符号 |
| 6 Running / Reproduction | 环境、命令、示例输出 | 代码块、灰色 Example 框 |
| 7 Limitations | 已知限制、下一步 | 项目符号列表 |
| Acknowledgements | 致谢 | 无 |
| References | 参考文献 | 悬挂缩进条目 |

这套结构的顺序是“读者理解项目的顺序”，不是“代码目录的顺序”。如果读者最关心实验结果，可以把 Evaluation 提前；如果项目是库/工具，可以把 API 放在 Architecture 后面。

### 2.1 一句话原则

每一节只回答一个问题：

- Overview：这是什么，为什么值得看？
- Architecture：它由哪些部分组成，边界在哪？
- Modules：每个部分怎么工作？
- Implementation：主流程怎么跑起来？
- Testing：怎么知道它是对的？
- Running：我怎么复现？
- Limitations：它现在还不行在哪？

如果某一节回答不了这个问题，就删掉或合并。

---

## 3. 排版规格

### 3.1 页面与正文

| 元素 | 数值 | LaTeX |
|---|---|---|
| 纸张 | US Letter，612 × 792 pt | `letterpaper` |
| 边距 | 上下左右 1 in | `margin=1in` |
| 版心 | 468 × 648 pt | 自动 |
| 正文 | Latin Modern Roman 10.91 pt | `11pt` |
| 行距 | 13.55 pt | 默认 `\baselineskip` |
| 段首缩进 | 0 | `\parindent=0pt` |
| 段间距 | 约 6.5 pt | `\parskip=6.5pt plus 1pt minus 1pt` |
| 页码 | 底部居中，10.91 pt | `\pagestyle{plain}` |
| 页眉 | 无 | 不加载 header |

> 原稿是 Letter，不是 A4。改成 A4 会让版心变窄，所有换行、盒子、表格都会变。

### 3.2 字号层级

| 元素 | 字号 | 字重/字体 |
|---|---|---|
| 文档标题 | 17.22 pt | Latin Modern Roman Regular，**不加粗** |
| 副标题/版本 | 11.96 pt | Regular |
| 作者/日期 | 10.91 pt | Regular |
| 一级标题 | 14.35 pt | Bold |
| 二级标题 | 11.96 pt | Bold |
| 正文 | 10.91 pt | Regular |
| 行内代码 | 8.95 pt | DejaVu Sans Mono |
| 代码块 | 8.95 pt | DejaVu Sans Mono |
| 脚注 | 8.97 pt | Regular |
| 页码 | 10.91 pt | Regular |

### 3.3 字体

原 PDF 嵌入：

- `LMRoman10-Regular / Bold / Italic`
- `LMRoman12-Bold`（标题）
- `LMRoman17-Regular`（文档标题）
- `DejaVuSansMono` / `DejaVuSansMono-Bold`
- `LMMathItalic10`、`LMMathSymbols10` 等

模板用 XeLaTeX + `fontspec`：

```latex
\setmainfont{lmroman10-regular.otf}[
  BoldFont=lmroman10-bold.otf,
  ItalicFont=lmroman10-italic.otf,
  BoldItalicFont=lmroman10-bolditalic.otf]
\setmonofont{DejaVuSansMono.ttf}[Scale=0.82, ...]
\setmathfont{latinmodern-math.otf}
```

`Scale=0.82` 让 11 pt 正文里的等宽字变成 8.95 pt。

### 3.4 中文排版

中文版用 `handout-zh.sty`，加载顺序：

```latex
\usepackage{handout}
\usepackage{handout-zh}
```

默认字体：

| 用途 | 字体 |
|---|---|
| 中文正文 | FandolSong（宋体） |
| 中文粗体 | FandolSong-Bold |
| 中文斜体/强调 | FandolKai（楷体） |
| 中文无衬线 | FandolHei（黑体） |
| 中文等宽 | FandolFang（仿宋） |
| 西文正文 | Latin Modern Roman |
| 西文等宽 | DejaVu Sans Mono |

选 Fandol 的原因：它随 TeX Live 分发，macOS / Linux / Windows / Overleaf 都能直接编译，不依赖系统字体。

如果你更想用 macOS 的宋体，把 `handout-zh.sty` 里的三行改成：

```latex
\setCJKmainfont{Songti SC}[BoldFont=Songti SC Bold]
\setCJKsansfont{PingFang SC}
\setCJKmonofont{Songti SC}
```

代价是这份 `.tex` 在其他机器上可能找不到字体，不再可移植。

中文正文仍保持原稿的 11 pt / 13.55 pt 网格，所以密度和英文版一致。中文与西文之间的间距由 `xeCJK` 自动处理，不手动加空格。

---

## 4. 颜色系统

| 角色 | Hex | 用在哪 |
|---|---|---|
| 蓝 | `#0074D9` | 默认 Callout、设计说明、提示 |
| 橙 | `#FF851B` | 需要强调的决策/警告/重点 |
| 深灰 | `#262626` | Example 框 |
| 分隔线灰 | `#666666` | 盒子标题下的 0.4 pt 横线 |
| 代码关键字蓝 | `#4B69C6` | `while`、`if`、类型标注 |
| 代码字符串红 | `#B32E26` | 字符串字面量、JSON 字符串 |
| 代码注释灰 | `#737373` | `# comment` |

正文、标题、页码、链接全黑。没有彩色标题、没有阴影、没有圆角、没有图标。

---

## 5. 盒子：按需使用

三种盒子共用同一套几何：

| 参数 | 数值 |
|---|---|
| 外宽 | 468 pt（正好版心宽） |
| 边框 | 1.5 pt，直角，无阴影 |
| 底色 | 白色 |
| 标题 | 10.91 pt Bold |
| 标题左内边距 | 15.2 pt |
| 标题下横线 | 0.4 pt，`#666666`，左右各缩进 15.2 pt |
| 横线位置 | 盒子顶边下约 25 pt |
| 正文左内边距 | 32.7 pt |
| 正文右内边距 | 19.5 pt |
| 跨页 | 允许；续页不重复标题和标题线 |

### 5.1 通用 Callout（最常用）

```latex
\begin{callout}{Design note: the adapter boundary}
  An adapter is a thin function, not a second implementation.
\end{callout}
```

默认蓝色。需要橙色或深灰：

```latex
\begin{callout}[problemorange]{Design decision: retrieval granularity}
  ...
\end{callout}

\begin{callout}[examplegray]{Assumption}
  ...
\end{callout}
```

适合放：

- 设计说明
- 关键假设
- 取舍与理由
- 读者容易踩的坑
- 一段需要被强调的结论

不要每节都放；一篇文章 2–5 个足够。

### 5.2 Example 框

```latex
\begin{examplebox}{Example: one email record}
\begin{lstlisting}[language=Python]
{"id": "em-01553", "subject": ""}
\end{lstlisting}
  The record has seven fields; \code{reply_to} may be \code{null}.
\end{examplebox}
```

适合放：

- 数据样例
- 配置片段
- API 返回示例
- 一段真实输出

### 5.3 可选：作业式 Problem 框

如果某天你要把文档做成“习题/作业”风格，`handout.sty` 里还保留了：

```latex
\begin{problem}{priority}{Mark email priority}{3}
  ...
\end{problem}
```

会自动编号，并支持 `\probref{priority}` 交叉引用。默认 `report.tex` 不使用它。

---

## 6. 代码、公式、表格

### 6.1 代码块

```latex
\begin{lstlisting}[language=Python]
def run_priority(email, lm):
    ...
\end{lstlisting}
```

风格：无底色、无边框、8.95 pt、行距 13.55 pt；关键字蓝、字符串红、注释灰。

### 6.2 行内代码

```latex
\code{run_priority}
\code{config.context_budget}
```

`\code` 内部用 `\detokenize`，所以下划线、`[`、`]`、`"` 都能直接写。不要写 `\code{agent\_loop}`。

### 6.3 公式

```latex
\[
  \operatorname{score}(q,d) = \sum_{t\in q} \operatorname{IDF}(t)\cdot
  \frac{f(t,d)\,(k_1+1)}{f(t,d)+k_1(1-b+b\,|d|/\operatorname{avgdl})}
\]
```

模板使用 `unicode-math` + Latin Modern Math，显示公式居中，不自动编号。

### 6.4 表格

```latex
\begin{center}
\begin{tabular}{lll}
  \toprule
  \textbf{Layer} & \textbf{Responsibility} & \textbf{Interface} \\
  \midrule
  Interface & chat, approvals & \code{UserIO} \\
  \bottomrule
\end{tabular}
\end{center}
```

规则：

- 只用横线，不用竖线。
- 表头粗体。
- 数字右对齐（`r`），文本左对齐（`l`）。
- 表格整体居中。
- 需要等宽标识符时用 `\code{}`。

---

## 7. 把项目内容放进模板

### 7.1 替换标题

```latex
\handouttitle
  {你的项目名：一句话定位}
  {Technical Report}
  {团队/作者}
  {Version 1.0.0 \quad 2026}
```

### 7.2 增删章节

```latex
\section{Overview}
...
\section{Architecture}
...
\section{Evaluation}
...
```

不需要的节直接删。`\section*{...}` 是不编号标题，用于 Acknowledgements、References、Appendix。

### 7.3 把项目模块写成小节

每个模块建议写四件事：

1. 它负责什么（一句话）。
2. 它的输入/输出接口。
3. 关键实现或算法。
4. 失败模式或限制。

```latex
\subsection{Retrieval}

The retriever builds an inverted index in a single pass. A query reads only
the postings of its terms, so its cost does not grow with the corpus.

\begin{lstlisting}[language=Python]
def search(query: str, k: int) -> list[Result]:
    ...
\end{lstlisting}

Failure modes: an empty query returns an empty list; an unknown term does not
raise.
```

### 7.4 把取舍写成 Callout

不要把所有设计取舍都塞进正文。挑 2–4 个最重要的：

```latex
\begin{callout}[problemorange]{Design decision: index whole emails or chunks?}
  Whole emails preserve context but make snippets noisy; chunks retrieve
  precisely but can cut a sentence in half. We index whole emails and build
  snippets at query time.
\end{callout}
```

### 7.5 把结果写成表

```latex
\begin{center}
\begin{tabular}{lrr}
  \toprule
  \textbf{Suite} & \textbf{Cases} & \textbf{Pass} \\
  \midrule
  Unit        & 42 & 42 \\
  Integration & 18 & 17 \\
  \bottomrule
\end{tabular}
\end{center}
```

### 7.6 把复现步骤写成代码块

每条命令单独一行，不加 `$` 提示符：

```latex
\begin{lstlisting}[language=Python]
uv sync
uv run pytest
uv run python -m yourpkg.report
\end{lstlisting}
```

---

## 8. 常用宏速查

| 宏 / 环境 | 作用 |
|---|---|
| `\handouttitle{标题}{副标题}{作者}{日期}` | 标题块 |
| `\section{...}` | 一级标题，自动编号 |
| `\subsection{...}` | 二级标题，自动编号 |
| `\section*{...}` | 不编号标题 |
| `\begin{callout}{标题}` | 蓝色 Callout |
| `\begin{callout}[problemorange]{标题}` | 橙色 Callout |
| `\begin{callout}[examplegray]{标题}` | 深灰 Callout |
| `\begin{examplebox}{标题}` | Example 框 |
| `\begin{problem}{slug}{标题}{分值}` | 可选：作业式 Problem 框 |
| `\probref{slug}` | “Problem N (slug)” 交叉引用 |
| `\code{...}` | 行内等宽代码 |
| `\itemhead{标签}{正文}` | 粗体等宽标签 + 悬挂缩进正文 |
| `\api{名称}{签名}{说明}` | API 行：粗体名称 + 蓝色签名 + 说明 |
| `\deliverable` | 粗体 `Deliverable:`（作业式文档用） |
| `\designdecision` | 粗体 `Design decision (yours):`（作业式文档用） |
| `\runline` | 粗体 `Run:`（作业式文档用） |
| `\runinhead{...}` | 独立成行的粗体小标题 |
| `\refentry{...}` | 悬挂缩进的参考文献条目 |
| `lstlisting` | 代码块 |
| `booktabs` | 三线表 |

---

## 9. 常见坑

| 问题 | 原因 | 解决 |
|---|---|---|
| 行内代码里的下划线报错 | 在 `\code` 外写了 `_` | 一律用 `\code{...}` |
| `\probref{agent\_loop}` 报 `Missing \endcsname` | label 里带 `\_` | 写 `\probref{agent_loop}` |
| 框内段落粘在一起 | 源文件没有空行 | 段落之间空一行 |
| 盒子跨页后标题线穿过正文 | overlay 画在续页顶部 | 用 `overlay unbroken and first`（模板已处理） |
| 编译找不到 `lmroman10-regular.otf` | 没用 XeLaTeX/LuaLaTeX | 用 `tectonic` 或 `xelatex`；Overleaf 选 XeLaTeX |
| 中文乱码 | 模板只配置了西文 | 加 `\setCJKmainfont{...}`，并确保系统有中文字体 |
| `listings` 里中文/Unicode 报错 | listings 对 Unicode 支持有限 | 中文代码块用 `verbatim` 或 `tcolorbox` 的 `listing` |
| 表格太宽 | 列太多或文字太长 | 用 `p{...}` 列、缩小字号，或拆表 |

---

## 10. 复刻精度

| 项目 | 原稿 | 模板 |
|---|---|---|
| 纸张/边距 | Letter / 1 in | 相同 |
| 正文字体/字号 | LM Roman 10.91 pt | 相同 |
| 行距 | 13.55 pt | 相同 |
| 等宽字体/字号 | DejaVu Sans Mono 8.95 pt | 相同 |
| 标题字号 | 14.35 / 11.96 / 17.22 | 相同 |
| 盒子边框 | 1.5 pt | 相同 |
| 盒子标题线 | 0.4 pt，缩进 15.2 pt | 相同 |
| 盒子内边距 | 32.7 / 19.5 pt | 相同 |
| 首页标题块 | 标题顶 70.4 pt | 约 72 pt（±2 pt） |
| 代码高亮 | 原稿自定义方案 | `listings` 近似，颜色相同 |
| 数学 | pdfTeX + LM Math Type1 | XeTeX + unicode-math + LM Math OTF |
| 字体嵌入 | Type1 子集 | OpenType/TTF 子集 |

差异主要来自引擎和数学字体，不是版式参数。正常阅读距离下，观感一致。

---

## 11. 一页检查清单

- [ ] 纸张 Letter，边距 1 in，正文 11 pt。
- [ ] 标题 17.22 pt、不加粗；一级标题 14.35 pt 粗体；二级 11.96 pt 粗体。
- [ ] 全文没有彩色标题、阴影、圆角、图标。
- [ ] 代码块无底色、无边框，8.95 pt。
- [ ] 行内标识符都用 `\code{}`。
- [ ] 段落之间有空行，框内也一样。
- [ ] Callout 不超过 5 个，Example 不超过 2 个。
- [ ] 表格用 booktabs，无竖线。
- [ ] 页码底部居中，无页眉。
- [ ] 最后一页检查：没有 `[?]`、没有文字出界。
