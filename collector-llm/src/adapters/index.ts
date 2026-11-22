/**
 * 适配器注册表 —— 新平台在这里注册一行即可接入前端。
 *
 * 新增平台三步：
 *   1. 在 src/lib/adapters/ 下新建文件，实现 QuotaAdapter 接口（见 src/lib/types.ts）
 *   2. 在下方数组中注册
 *   3. 完成——前端自动渲染新平台的板块
 */
import type { QuotaAdapter } from '../types';
import { magpieAdapter } from './magpie';
import { googleAdapter } from './google';

export const adapters: QuotaAdapter[] = [magpieAdapter, googleAdapter];
