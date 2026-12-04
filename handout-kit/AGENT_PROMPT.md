# 任务：把我的项目整理成一份中文技术报告 PDF

我已经把 `handout-kit` 放在项目里。这个 kit 复刻的是 CS329Z Assignment 1 handout 的视觉系统：Letter 纸张、1 inch 边距、Latin Modern 10.91 pt 正文、13.55 pt 行距、FandolSong 中文、DejaVu Sans Mono 8.95 pt 代码、三种彩色盒子、booktabs 三线表。

## 你会用到的文件

| 文件 | 用途 |
|---|---|
| `handout.sty` | 版式样式，**不要改** |
| `handout-zh.sty` | 中文字体，**不要改** |
| `template-zh.tex` | 空白模板，复制它来写 |
| `report-zh.pdf` / `report-zh.tex` | 已填好的示例，**只参考结构和盒子用法，不要复制 Project Atlas 的内容** |
| `CONTENT_BRIEF.md` | 项目信息问卷；如果我填了，以它为准 |

## 第一步：读项目，先给提纲

阅读项目的 `README`、目录结构、核心模块、测试/评估脚本。然后先输出：

1. 一份 5–8 节的提纲，每节一句话说明写什么；
2. 每节准备使用的真实素材：模块名、接口、命令、测试名、指标；
3. 你不确定或项目里没有的内容，明确标出来。

**不要套用示例里不存在的章节。** 项目没有 evaluation，就不要写“评估”；没有 pipeline，就把“核心流水线”改成“核心模块”。提纲经我确认后，再写正文。

## 第二步：生成正文

把 `template-zh.tex` 复制为 `project-report.tex`，按确认后的提纲填写。

写作要求：

- 正文中文；代码、命令、API 名、文件路径保持英文。
- 不编造数据、指标、实验结果。没有就删掉，或写“未测量”。
- 每节 2–5 段；全文目标 4–8 页。
- 先讲“为什么/是什么”，再讲“怎么做”；不要把 README 原样贴进来。
- 代码块只放关键片段，不要整文件粘贴。
- 表格只放真实对比或清单；没有数据就不要做表。
- 参考文献用 `\refentry{...}`，作者-年份制，不编号。
- 全文不要出现 `TODO`、`Project Atlas`、示例里的 `atlas/` 路径。

## 版式硬约束

- 不要改 `handout.sty` / `handout-zh.sty` 的字体、字号、边距、颜色、盒子几何。
- 中文正文用 FandolSong；不要换字体，除非我明确要求。
- 代码块用 `lstlisting`，不要加底色、边框、行号。
- 表格用 `booktabs`，只用横线，不用竖线。
- 盒子只用这三种：
  - `\begin{callout}{标题}`：蓝色，设计说明/假设/提示
  - `\begin{callout}[problemorange]{标题}`：橙色，关键取舍/决策
  - `\begin{examplebox}{标题}`：深灰，数据/配置/输出示例
- 全文 Callout 不超过 5 个，Example 不超过 2 个。
- 段落之间空一行；框内段落也一样。
- 行内标识符一律用 `\code{...}`，不要手写 `\_`。
- 不要新增 LaTeX 宏包；只用 `handout.sty` 已加载的包。

## 第三步：编译与检查

```bash
cd handout-kit
tectonic project-report.tex
```

如果环境没有 `tectonic`，用：

```bash
xelatex project-report.tex
xelatex project-report.tex
```

检查：

- 编译日志没有 `Overfull \hbox`（有就改文案或换行，不要缩小字体）。
- PDF 里没有 `[?]`、`??`。
- 最后一页没有只剩一两行的孤行。
- 盒子跨页时，续页顶部没有多出一条标题线。
- 页码在底部居中，无页眉。
- 中文没有乱码，代码没有变字体。

## 交付

1. `project-report.pdf`：最终 PDF；
2. `project-report.tex`：源码；
3. 一段 5–10 行的说明：你用了哪些真实素材、删了哪些示例章节、有哪些假设。

如果某项信息缺失，做最小假设并在说明里列出；不要停下来反复问我。提纲阶段除外。
