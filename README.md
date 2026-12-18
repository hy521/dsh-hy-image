# dsh-hy-image

极简 DeepSeek Harness 生图插件。只注册一个 `hy_generate_image` 工具，调用 OpenAI 兼容的 `/images/generations` 接口，把返回的 `b64_json` 保存为 DSH 图片附件并显示在对话里。

不带画布、图库、订阅登录、导入导出或后台路由。运行时无第三方依赖，只用 DSH 宿主提供的 `@deepseek-ai/dsh-tools` 与 `@deepseek-ai/schemastery`。

## 配置

在插件配置里填写：

- `baseURL`：OpenAI 兼容接口根地址，以 `/v1` 结尾。
- `apiKey`：该接口的 Key。
- `model`：默认 `hy-image-v3.5-preview`。
- `timeoutMs`：默认 120000。

## 使用

重启 DSH 后，在对话里直接说“画一只橘猫坐在窗台上看夕阳”。模型应调用 `hy_generate_image`，图片会作为附件出现在回复中。

只支持文生图，不支持图生图或局部修改。
