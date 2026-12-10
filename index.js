export const inject = ['tools', 'credentials']

export async function apply(ctx, config) {
  // Read API key from credentials (set by user via DSH credential management)
  // Fallback: check config.apiKey (for backward compat) and env var
  let apiKey = config.apiKey
  if (!apiKey && ctx.credentials) {
    const resolved = await ctx.credentials.resolve('XING_VIDEO_API_KEY')
    if (resolved) apiKey = resolved.value
  }
  if (!apiKey) {
    apiKey = process.env.XING_VIDEO_API_KEY || ''
  }
  if (!apiKey) {
    console.error('[xing-video-provider] No API key found. Set XING_VIDEO_API_KEY credential or env var.')
  }

  const baseURL = config.baseURL || 'https://api-maas.teleai.com.cn'
  const submitPath = config.submitPath || '/aipaas/mllm/v1/xingchenVideoGen/video-synthesis'
  const taskPath = config.taskPath || '/v1/tasks/'
  const filePrefix = config.filePrefix || baseURL + '/aipaas-file/lm/'
  const modelId = config.modelId || 'Xing-Video2.1'

  ctx.tools.register({
    name: 'generate_xing_video',
    description: 'Generate a video using Xing-Video2.1 (Tianyi API). Text-to-video via async task API. Returns the video URL and downloads the file to the workspace. Requires XING_VIDEO_API_KEY credential to be configured.',
    parameters: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'The text prompt describing the video to generate (text-to-video).',
        },
        resolution: {
          type: 'string',
          enum: ['480P', '720P'],
          description: 'Video resolution: 480P (default) or 720P.',
        },
        duration: {
          type: 'number',
          description: 'Video duration in seconds, 5.0 to 15.0 (default 5.0).',
        },
        ratio: {
          type: 'string',
          description: 'Aspect ratio, e.g. "16:9" or "9:16".',
        },
        inputJson: {
          type: 'string',
          description: 'Override the entire input object as JSON (advanced: for image-to-video with media array).',
        },
        parametersJson: {
          type: 'string',
          description: 'Override the entire parameters object as JSON.',
        },
        download: {
          type: 'boolean',
          description: 'Download the generated video to the workspace (default true).',
        },
        timeout: {
          type: 'number',
          description: 'Polling timeout in seconds (default 300).',
        },
      },
      required: ['prompt'],
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          taskId: { type: 'string' },
          videoUrl: { type: 'string' },
          downloadedPath: { type: 'string' },
          note: { type: 'string' },
        },
      },
      render(args, value) {
        const lines = []
        lines.push({ type: 'text', text: 'Video generation ' + (value.success ? 'succeeded' : 'failed') + '.' })
        if (value.taskId) lines.push({ type: 'text', text: 'Task ID: ' + value.taskId })
        if (value.videoUrl) lines.push({ type: 'text', text: 'Video URL: ' + value.videoUrl })
        if (value.downloadedPath) lines.push({ type: 'text', text: 'Downloaded to: ' + value.downloadedPath })
        if (value.note) lines.push({ type: 'text', text: value.note })
        return lines
      },
    },
    async execute(args) {
      if (!apiKey) throw new Error('API key not configured. Set XING_VIDEO_API_KEY credential in DSH settings.')
      const resolution = args.resolution || '480P'
      const duration = args.duration || 5.0
      const ratio = args.ratio
      const inputJson = args.inputJson
      const parametersJson = args.parametersJson
      const doDownload = args.download !== false
      const timeout = args.timeout || 300
      const interval = 5

      let input
      if (inputJson) { input = JSON.parse(inputJson) } else { input = { prompt: args.prompt } }

      let parameters
      if (parametersJson) { parameters = JSON.parse(parametersJson) } else {
        parameters = { resolution, duration }
        if (ratio) parameters.aspect_ratio = ratio
      }

      const submitUrl = baseURL + submitPath
      const submitBody = JSON.stringify({ model: modelId, input, parameters })
      const submitResp = await fetchJson(submitUrl, 'POST', submitBody, apiKey)
      const output = submitResp.output || {}
      const taskId = output.task_id || submitResp.task_id
      if (!taskId) throw new Error('Submit did not return task_id: ' + JSON.stringify(submitResp).substring(0, 500))

      const pollUrl = baseURL + taskPath + encodeURIComponent(taskId)
      const result = await pollTask(pollUrl, apiKey, interval, timeout)

      const videoUrls = collectVideoUrls(result)
      if (videoUrls.length === 0) {
        return { success: true, taskId, videoUrl: '', note: 'Task succeeded but no video URL found' }
      }

      const videoUrl = toFullUrl(videoUrls[0], filePrefix)
      const resultData = { success: true, taskId, videoUrl }

      if (doDownload) {
        try {
          const videoPath = await downloadVideo(videoUrl, taskId)
          resultData.downloadedPath = videoPath
        } catch (e) {
          resultData.note = 'Download failed: ' + e.message
        }
      }

      return resultData
    },
  })
}

// ---- Helpers ----

async function fetchJson(url, method, body, apiKey) {
  const headers = { 'Authorization': 'Bearer ' + apiKey, 'Accept': 'application/json' }
  if (body) headers['Content-Type'] = 'application/json'
  const resp = await fetch(url, { method, headers, body })
  const raw = await resp.text()
  let data
  try { data = JSON.parse(raw) } catch { throw new Error('Response is not JSON: ' + raw.substring(0, 500)) }
  if (data.code && data.success === false) {
    const hints = {
      '10011048': 'Model only supports video_synthesis protocol',
      '10011013': 'Old API requires X-APP-ID',
      '20002': 'Gateway error, retry later',
      '10903': 'Old query API, use /v1/tasks/',
      '992008': 'Result not ready',
    }
    const hint = hints[data.code] || ''
    throw new Error('API rejected code=' + data.code + ' ' + (data.message || '') + (hint ? ' | ' + hint : ''))
  }
  return data
}

async function pollTask(url, apiKey, interval, timeout) {
  const deadline = Date.now() + timeout * 1000
  while (true) {
    const resp = await fetchJson(url, 'GET', null, apiKey)
    const output = resp.output || resp.data || resp
    const status = String(output.task_status || output.status || resp.status || '').toUpperCase()
    if (['SUCCEEDED', 'SUCCESS', 'COMPLETED', 'SUCCEED'].includes(status)) return resp
    if (['FAILED', 'FAILURE', 'ERROR', 'CANCELLED', 'CANCELED'].includes(status)) {
      throw new Error('Task failed: ' + JSON.stringify(resp).substring(0, 500))
    }
    if (Date.now() >= deadline) {
      throw new Error('Polling timeout after ' + timeout + 's')
    }
    await sleep(interval * 1000)
  }
}

function collectVideoUrls(node, acc = []) {
  if (Array.isArray(node)) {
    for (const v of node) collectVideoUrls(v, acc)
  } else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (typeof v === 'string' && (k.toLowerCase().includes('video') || v.toLowerCase().split('?')[0].endsWith('.mp4') || v.toLowerCase().split('?')[0].endsWith('.mov'))) {
          acc.push(v)
        } else {
          collectVideoUrls(v, acc)
        }
    }
  }
  return acc
}

function toFullUrl(path, prefix) {
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) return path
  return prefix + path.replace(/^\//, '')
}

async function downloadVideo(url, taskId) {
  const headers = (url.includes('X-Amz-Signature=') || url.includes('X-Amz-Credential=')) ? {} : {}
  const resp = await fetch(url, { headers })
  if (!resp.ok) throw new Error('Download failed: HTTP ' + resp.status)
  const buffer = await resp.arrayBuffer()
  const fs = await import('node:fs')
  const path = await import('node:path')
  const outputDir = 'output'
  fs.mkdirSync(outputDir, { recursive: true })
  const fileName = 'xing_video_' + taskId.substring(0, 8) + '_' + Date.now() + '.mp4'
  const filePath = path.resolve(outputDir, fileName)
  fs.writeFileSync(filePath, Buffer.from(buffer))
  return filePath
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}
