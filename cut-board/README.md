# 余板裁板刻度计算器（cut-board）

木工下锯前用来确认：**靠基准边一侧留多宽（或多高），还能保证这一锯之后手头余板做齐全部未领板件**。

纯前端 TypeScript + React + Vite 实现，所有计算在浏览器本地完成；用 Docker Compose 启动后由 nginx 托管静态产物。

## 业务规则

- 录入一块矩形余板、锯缝宽度，以及 **1–6 件**板件的长、宽，全部为**整数毫米**，边长上限 **1200 mm**。
- 板件**方向固定**：板件宽 `w` 只能沿余板水平方向、高 `h` 只能沿竖直方向，不允许旋转匹配。
- 只做贯穿整板的裁切：
  - **纵切 V**：锯线竖直贯穿，按**左侧基准边**量净尺寸 `s`；
  - **横切 H**：锯线水平贯穿，按**下侧基准边**量净尺寸 `s`。
- 锯缝宽度独立计损，且**锯缝可越过板边（修边）**：`s` 可取 `0..板边长` 的任意整数；另一侧净尺寸为 `板边长 − 锯缝 − s`，非正即不产生余板。
- 选定板号与切向后，列出**全部可行整数刻度**，并把连续刻度合并为**互不相连的区间**分开显示；没有可行刻度时明确提示。
- 按基准边一侧的**实测净尺寸**登记实切；即使锯偏（不在推荐刻度内）也按实切更新余板，随后按最新状态重算。
- 余板尺寸与某未领板件**完全相符**时可领作该板件，领过的板退出裁切；全部领齐显示完工。

## 刻度判定口径

对每个候选整数刻度 `s`，同时满足：

1. 基准边一侧的净料放得下所选板件（方向固定）；
2. 下锯后产生的另一侧余料，连同其它手头余板，仍能用贯穿切做出其余全部未领板件。

排料可行性用位掩码 + 记忆化递归求解（板件数 ≤ 6），`minW/minH` 借助可行性对尺寸的单调性做二分搜索；多块余板用逐板 DFS 分配判定。

## 本地运行

需要 Node.js 20+。

```bash
npm install
npm run dev        # 开发服务器，默认 http://localhost:5173
npm run build      # 类型检查 + 生产构建到 dist/
npm run preview    # 预览生产构建
```

## Docker Compose 启动

```bash
docker compose up --build -d
# 浏览器打开 http://localhost:8080
docker compose logs -f
docker compose down
```

多阶段构建：Node 镜像内 `npm ci && npm run build`，再把 `dist/` 拷入 nginx:alpine。

## 测试

```bash
npm run typecheck  # 应用与测试两套 tsconfig 严格类型检查
npm test           # 核心算法/状态单元测试（node:test，22 个）
npm run test:dom   # 先构建，再用 jsdom 挂载真实 dist 做网页交互测试（6 个）
npm run test:all   # 上面三项依次执行
npm run demo       # 命令行端到端场景：查刻度→锯偏→实切→领板→完工
```

说明：仓库同时保留了 vitest 配置；在部分受限沙箱中 vitest 的 worker 进程退出会触发 tinypool 栈溢出（环境问题，与被测代码无关），因此默认测试脚本改用 Node 内置 `node:test` 运行，测试代码通过 `test/shims/vitest.ts` 兼容层复用同一套 `describe/it/expect` 写法。

## 目录结构

```
src/
  core/
    types.ts      # 领域模型
    packer.ts     # 贯穿切排料可行性、可行刻度、区间合并
    state.ts      # 初始化、实切登记、领板、派生计算与输入校验
  components/     # 录入表单、工作台、余板示意图
test/
  unit/           # 核心单元测试
  helpers/        # jsdom 事件助手
  shims/          # vitest API 兼容垫片
  dom.test.ts     # 真实构建产物的网页交互测试
  e2e-demo.ts     # 命令行端到端演示
```
