# Xing-Video2.1 视频生成工具

通过天翼（teleai）API 调用 Xing-Video2.1 模型生成视频。

## 功能

- 文生视频（Text-to-Video）：输入文字描述，生成视频
- 图生视频（Image-to-Video）：通过 inputJson 传入 media 数组
- 异步任务制：提交 → 轮询 → 下载

## 工具

注册了 `generate_xing_video` 工具，agent 可以直接调用：

```
generate_xing_video({
  prompt: "一只橘猫在草地上奔跑",
  resolution: "480P",
  duration: 5.0
})
```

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

1. 提交：`POST /aipaas/mllm/v1/xingchenVideoGen/video-synthesis`
2. 轮询：`GET /v1/tasks/{task_id}`
3. 下载：`video_url`（预签名链接，2 小时有效）

## 注意

- Xing-Video2.1 是视频生成模型，不支持对话接口（chat/completions）
- 预签名下载链接不能带 Authorization 头
- 生成的视频默认下载到 `output/` 目录
