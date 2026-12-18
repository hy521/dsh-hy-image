import { defineTool } from '@deepseek-ai/dsh-tools'
import z from '@deepseek-ai/schemastery'

export const name = 'dsh-hy-image'
export const inject = ['tools', 'attachments']

const DEFAULT_BASE_URL = ''
const DEFAULT_MODEL = 'hy-image-v3.5-preview'
const DEFAULT_TIMEOUT_MS = 120000
const MAX_RESPONSE_BYTES = 32 * 1024 * 1024

function volatileField(schema) {
  return typeof schema.volatile === 'function' ? schema.volatile() : schema
}

export const Config = z.object({
  baseURL: volatileField(z.string().default(DEFAULT_BASE_URL).description('OpenAI 兼容接口根地址，以 /v1 结尾')),
  apiKey: volatileField(z.string().default('').role('secret').description('接口 Key，与 Cherry Studio 里该供应商相同')),
  model: volatileField(z.string().default(DEFAULT_MODEL).description('生图模型 ID')),
  timeoutMs: volatileField(z.number().min(5000).max(300000).default(DEFAULT_TIMEOUT_MS).description('请求超时（毫秒）')),
})

function unwrap(value, fallback) {
  const current = value !== null && typeof value === 'object' && typeof value.get === 'function'
    ? value.get()
    : value
  return current === undefined || current === null || current === '' ? fallback : current
}

function readConfig(config = {}) {
  return {
    baseURL: String(unwrap(config.baseURL, DEFAULT_BASE_URL)).trim().replace(/\/+$/, ''),
    apiKey: String(unwrap(config.apiKey, '')).trim(),
    model: String(unwrap(config.model, DEFAULT_MODEL)).trim(),
    timeoutMs: Number(unwrap(config.timeoutMs, DEFAULT_TIMEOUT_MS)),
  }
}

function detectMediaType(bytes) {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png'
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP') return 'image/webp'
  if (bytes.length >= 6 && ['GIF87a', 'GIF89a'].includes(String.fromCharCode(...bytes.subarray(0, 6)))) return 'image/gif'
  return undefined
}

function extensionOf(mediaType) {
  return { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }[mediaType]
}

function redact(text, secret) {
  return secret ? text.split(secret).join('[redacted]') : text
}

async function readLimitedText(response) {
  const text = await response.text()
  if (new TextEncoder().encode(text).byteLength > MAX_RESPONSE_BYTES) {
    throw new Error('生图接口返回过大，已停止处理')
  }
  return text
}

export function apply(ctx, config = {}) {
  ctx.tools.register(defineTool({
    name: 'hy_generate_image',
    description: 'Generate one image from a text prompt using the configured Hunyuan image model. Use this whenever the user asks to draw, create, or generate an image. Do not draw SVG instead.',
    parameters: {
      prompt: { type: 'string', required: true, description: 'Detailed image prompt, including subject, style, composition, colors, and mood.' },
      size: { type: 'string', description: 'Optional pixel size such as 1024x1024, 1024x1536, or 1536x1024. Defaults to 1024x1024.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          attachment: { type: 'object', additionalProperties: true, required: true },
          prompt: { type: 'string', required: true },
          model: { type: 'string', required: true },
          url: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [
        {
          type: 'text',
          text: value.url
            ? `图片已生成（${value.model}）：${value.prompt}\n\n最终回复必须原样输出下面这一行 Markdown 图片，让用户能直接看到图，不要只用文字描述：\n\n![生成图片](${value.url})`
            : `图片已生成（${value.model}）：${value.prompt}`,
        },
        { type: 'image', attachment: value.attachment },
      ],
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const prompt = String(args?.prompt ?? '').trim()
      if (!prompt) throw new Error('prompt 不能为空')
      const size = String(args?.size ?? '1024x1024').trim() || '1024x1024'
      const settings = readConfig(config)
      if (!settings.baseURL) throw new Error('尚未配置 baseURL，请到插件配置里填写接口根地址（以 /v1 结尾）')
      if (!settings.apiKey) throw new Error('尚未配置 apiKey，请到插件配置里填写接口 Key')
      if (!/^https?:\/\//i.test(settings.baseURL)) throw new Error('baseURL 必须是 http:// 或 https:// 地址')

      const timeoutSignal = AbortSignal.timeout(settings.timeoutMs)
      const signal = exec?.signal ? AbortSignal.any([exec.signal, timeoutSignal]) : timeoutSignal
      let response
      try {
        response = await fetch(`${settings.baseURL}/images/generations`, {
          method: 'POST',
          redirect: 'error',
          signal,
          headers: {
            authorization: `Bearer ${settings.apiKey}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ model: settings.model, prompt, size }),
        })
      } catch (error) {
        if (timeoutSignal.aborted && !exec?.signal?.aborted) throw new Error(`生图请求超时（${Math.round(settings.timeoutMs / 1000)} 秒）`)
        throw error
      }

      const text = await readLimitedText(response)
      if (!response.ok) {
        throw new Error(`生图接口请求失败（${response.status}）：${redact(text, settings.apiKey).slice(0, 1000)}`)
      }
      let payload
      try {
        payload = JSON.parse(text)
      } catch {
        throw new Error('生图接口返回的不是 JSON')
      }
      const sourceUrl = typeof payload?.data?.[0]?.url === 'string' && /^https:\/\//i.test(payload.data[0].url)
        ? payload.data[0].url
        : ''
      const b64 = payload?.data?.[0]?.b64_json
      if (typeof b64 !== 'string' || !b64) throw new Error('生图接口没有返回 b64_json 图片数据')
      const bytes = Buffer.from(b64.replace(/\s+/g, ''), 'base64')
      if (!bytes.length) throw new Error('生图接口返回的图片数据为空')
      const mediaType = detectMediaType(bytes)
      if (!mediaType) throw new Error('生图接口返回的不是 PNG、JPEG、WebP 或 GIF 图片')
      const attachment = await ctx.attachments.saveImage({
        data: new Uint8Array(bytes),
        mediaType,
        name: `hy-image.${extensionOf(mediaType)}`,
      })
      return { attachment, prompt, model: settings.model, url: sourceUrl }
    },
  }))
}
