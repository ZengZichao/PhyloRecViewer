# 冻结的基准数据

**中文** | [English](./README.md)

这四张表是随仓库发布的冻结基准汇总，即 `MANIFEST.json` 中记录的测量结果；它们由十次独立的 `npm run measure` 运行归并而成，常规开发不会原地重新生成它们。

这些表描述的工作树由 MANIFEST 中的以下字段标识：`source_commit`（运行测量机器上的 `git rev-parse HEAD`）、`source_dirty`（该工作副本是否还带有未提交的源代码变更）与 `source_tree_sha256`（测量路径上文件的哈希）。它们作为**输入集合**是可复现的——四张表可由已提交的每次运行表逐字节重新归并——但毫秒数本身不是固定值：请在你自己的提交上运行 `npm run measure` 得到对应计时，拟合指数也会随运行环境变化。

合成扫描由 `scripts/synthetic.ts` 生成（确定性、单一随机种子）；每个输入在计时前都会经过应用自身的一致性检查，因此表中描述的都是软件接受的调和结果。

- `benchmarks-datasets-median.csv`、`benchmarks-datasets-runs.csv`——参考数据集，十次运行的中位数与全部十次运行。
- `benchmarks-sweep-median.csv`、`benchmarks-sweep-runs.csv`——合成规模扫描，十次运行的中位数与全部十次运行。
- `MANIFEST.json`——输入、SHA-256、主机信息、运行协议、源代码修订与工作树哈希，以及拟合指数。

如需在不改动冻结表的情况下复现归并：

```bash
npm run measure                       # 写入 _build/benchmarks*.csv
python3 scripts/aggregate-measurements.py --from-runs --check
```

`--from-runs` 读取已提交的 `*-runs.csv` 输入，`--check` 在临时目录中重新计算并比较，不会写入任何文件。省略 `--check` 时结果写入 `_build/aggregates/`。只有在明确要生成一套新的冻结表时才使用 `--in-place`。

命令行导出命令见[命令行参考](../docs/CLI.zh-CN.md)，基准工作流见[贡献指南](../CONTRIBUTING.zh-CN.md#基准脚本)。