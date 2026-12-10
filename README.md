# Xing-Video2.1 DSH Plugin

DSH 插件：通过天翼（teleai）API 调用 Xing-Video2.1 模型生成视频，支持文生视频和图生视频。

## 功能

- **文生视频**：输入文字描述，生成视频
- **图生视频**：通过 `inputJson` 传入 media 数组
- 异步任务制：提交 → 轮询 → 下载

## 安装

1. 将本目录复制到工作区
2. 在 DSH 中安装：`plugin_manager → install_bundle → 选择本目录`
3. 配置 API Key：在 DSH 设置中添加凭证 `XING_VIDEO_API_KEY`（值填你的天翼 API Key）

## 使用

安装后 agent 可直接调用 `generate_xing_video` 工具：

```javascript
generate_xing_video({
  prompt: "一只橘猫在草地上奔跑",
  resolution: "480P",
  duration: 5.0
})
```

生成的视频自动下载到工作区 `output/` 目录。

## 参数

| 参数 | 类型 | 说明 |
|------|------|------|
| prompt | string | 视频描述（文生视频） |
| resolution | string | 480P 或 720P，默认 480P |
| duration | number | 时长 5.0~15.0 秒，默认 5.0 |
| ratio | string | 画幅比例，如 16:9 |
| inputJson | string | 高级：覆盖 input 对象（用于图生视频） |
| parametersJson | string | 高级：覆盖 parameters 对象 |
| download | boolean | 是否下载视频到工作区，默认 true |
| timeout | number | 轮询超时秒数，默认 300 |

## API 链路

1. 提交：`POST https://api-maas.teleai.com.cn/aipaas/mllm/v1/xingchenVideoGen/video-synthesis`
2. 轮询：`GET https://api-maas.teleai.com.cn/v1/tasks/{task_id}`
3. 下载：`video_url`（预签名链接，2 小时有效）

## 注意

- Xing-Video2.1 是视频生成模型，不支持对话接口（chat/completions）
- 预签名下载链接不能带 Authorization 头
- API Key 不在此仓库中，使用者需在自己的 DSH 里配置 `XING_VIDEO_API_KEY` 凭证

## 文件结构

```
xing-video-provider/
├── package.json              # 包清单
├── cordis.patch.yml         # DSH 插件配置（无 API Key）
├── index.js                 # 工具注册代码
├── locale/
│   ├── en.json              # 英文元数据
│   └── zh.json              # 中文元数据
├── docs/
│   └── DETAIL.md            # 详情文档
└── icon.svg                 # 插件图标
```
