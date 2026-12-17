# PrismFox Chromium Engine Build Pipeline (BSD-3-Clause)

独立、100% 开源可审计的 **去品牌化 BSD-3-Clause Chromium 内核编译流水线**，与闭源商业外壳（PrismFox 3.0）完全解耦。

## 商业分发合规保证

本流水线默认锁定以下 GN 编译开关（在 [gn/prismfox-common.gn](gn/prismfox-common.gn) 中强制校验）：

| 合规维度 | 编译开关 | 合规效果 |
| :--- | :--- | :--- |
| **开源许可** | 上游 Chromium (`BSD-3-Clause`) | 允许闭源商业再分发，只需保留 `LICENSE-CHROMIUM-BSD-3-CLAUSE.txt`、`CREDITS.html` 与 `NOTICE.txt` |
| **去品牌化** | `is_chrome_branded = false` | 零 Google Chrome 商标、零 Google 更新器、零官方 API Key |
| **零专利编解码** | `proprietary_codecs = false` + `ffmpeg_branding = "Chromium"` | 仅启用 VP8/VP9/AV1/Opus/Vorbis 等开源免版税编解码，彻底规避 H.264/HEVC/AAC 专利费 |
| **零专有 DRM** | `enable_widevine = false` + `bundle_widevine_cdm = false` | 不包含任何 Widevine 二进制或宿主验证模块 |
| **零遥测与零非自由组件** | `enable_reporting = false` + `safe_browsing_use_unrar = false` + `distribution/policies.json` | 剥离非自由 UnRAR 库，彻底关闭崩溃上报、云端同步、登录引导与 Safe Browsing 外联 |

## 构建模式与资源说明（重要）

> Chromium 全量源码编译体积比 Firefox/Gecko 更大（编译中间产物约需 **40–60 GB 磁盘**、**16–32 GB 内存**，4 核机器全量编译约需 4–8 小时）：
>
> - **推荐方式 1（GitHub Self-Hosted Runner / 高配云主机 / 本地 16 核+32 GB 机器）**：
>   在 GitHub Actions 触发时勾选 `use_self_hosted: true`，或在本地直接执行：
>   ```bash
>   node scripts/verify-chromium-compliance.mjs
>   node scripts/apply-debrand.mjs --src <chromium-src> --gn gn/win-x64.gn
>   gn gen out/Release && ninja -C out/Release chrome
>   node scripts/package-chromium.mjs --src <chromium-src> --out <chromium-src>/out/Release --platform win --arch x64
>   ```
> - **方式 2（免费 GitHub 托管 Runner 试跑）**：
>   工作流已采用官方轻量源码包 `chromium-<version>-lite.tar.xz`（仅 ~1.2 GB，省去 40 GB Git 历史）+ 16 GB Swap + `symbol_level = 0` 瘦身优化；受限于 GitHub 免费 Runner 6 小时上限，推荐优先验证 Linux x64 或接入一台低成本临时 Self-Hosted Runner（如 16c/32GB 竞价实例约几元人民币即可 30 分钟编完）。

## 产物接入 PrismFox 3.0

编译完成后，下载 `prismfox-chromium-*.zip` 和 `checksums-*.json`，在 PrismFox 3.0 根目录执行一键安装：

```bash
bun scripts/install-chromium-engine.ts --archive dist-chromium/prismfox-chromium-3.0.0-cr160.0.8195.45-win-x64.zip --checksums dist-chromium/checksums-win-x64.json
```

安装脚本会自动完成：
1. SHA-256 完整性校验（压缩包 + `prismfox-chromium.exe`）
2. 商业合规扫描（零 Widevine / 零 Google 品牌 / 含 `NOTICE.txt` & `policies.json`）
3. 自动部署到 `dist-windows/PrismFox-3.0-Desktop-GUI/chromium/` 并注册到 PrismFox 3.0 内核管理器，打开即可直接选用自研 BSD Chromium 内核！
