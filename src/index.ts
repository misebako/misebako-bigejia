import { generateBigejiaFeed } from './bigejia'
import type { PluginHookApi } from './types'

export default function setup(api: PluginHookApi): void {
  api.on('feed:generate', generateBigejiaFeed)
}
